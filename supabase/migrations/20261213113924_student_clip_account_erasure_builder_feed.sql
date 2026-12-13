-- Extend only the latest, lease-bound privacy Storage phases. No global sweep
-- and no change to claim, data purge, safety review or the schema fingerprint.
create or replace function public.account_deletion_storage_batch(request_id_input uuid, lease_token_input uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.account_deletion_jobs%rowtype; files jsonb;
begin
  select * into j from public.account_deletion_jobs where request_id=request_id_input for update;
  if not found or j.target_user_id is null or j.state<>'processing' or j.phase not in ('database','storage') or j.lease_token is distinct from lease_token_input or j.lease_until<=now() then raise exception 'PRIVACY_JOB_LEASE_INVALID'; end if;
  if not exists(select 1 from public.platform_admins a
    where a.user_id=j.operator_id and a.status='active' and a.role in ('owner','operator'))
  then raise exception 'PRIVACY_OPERATOR_REVOKED'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('bucket',bucket_id,'path',name)),'[]') into files
  from (select bucket_id,name from storage.objects where owner_id=j.target_user_id::text or owner=j.target_user_id
    or (bucket_id in ('quest-evidence','real-build-evidence') and split_part(name,'/',1)=j.target_user_id::text)
    or (bucket_id='student-project-clips' and starts_with(name,j.target_user_id::text||'/')) order by bucket_id,name limit 100) batch;
  update public.account_deletion_jobs set phase='storage',updated_at=now(),lease_until=now()+interval '10 minutes' where request_id=j.request_id;
  return files;
end; $$;

create or replace function public.finish_account_deletion_job(request_id_input uuid, lease_token_input uuid)
returns void language plpgsql security definer set search_path='' as $$
declare j public.account_deletion_jobs%rowtype; ref record; remains boolean;
begin
  select * into j from public.account_deletion_jobs where request_id=request_id_input for update;
  if not found or j.target_user_id is null or j.state<>'processing' or j.phase<>'storage' or j.lease_token is distinct from lease_token_input or j.lease_until<=now() then raise exception 'PRIVACY_JOB_LEASE_INVALID'; end if;
  if not exists(select 1 from public.platform_admins a
    where a.user_id=j.operator_id and a.status='active' and a.role in ('owner','operator'))
  then raise exception 'PRIVACY_OPERATOR_REVOKED'; end if;
  if exists(select 1 from auth.users where id=j.target_user_id)
    or exists(select 1 from storage.objects where owner_id=j.target_user_id::text or owner=j.target_user_id or (bucket_id in ('quest-evidence','real-build-evidence') and split_part(name,'/',1)=j.target_user_id::text)
    or (bucket_id='student-project-clips' and starts_with(name,j.target_user_id::text||'/')))
  then raise exception 'PRIVACY_DELETION_NOT_VERIFIED'; end if;
  for ref in select distinct n.nspname as schema_name,t.relname as table_name,a.attname as column_name
    from pg_catalog.pg_constraint c join pg_catalog.pg_class t on t.oid=c.conrelid join pg_catalog.pg_namespace n on n.oid=t.relnamespace
    cross join lateral unnest(c.conkey) k(attnum) join pg_catalog.pg_attribute a on a.attrelid=t.oid and a.attnum=k.attnum
    where c.contype='f' and n.nspname='public' and c.confrelid in ('auth.users'::regclass,'public.profiles'::regclass)
  loop
    execute format('select exists(select 1 from %I.%I where %I=$1)',ref.schema_name,ref.table_name,ref.column_name) into remains using j.target_user_id;
    if remains then raise exception 'PRIVACY_DELETION_NOT_VERIFIED'; end if;
  end loop;
  -- The owner-folder check above already established that no clip objects
  -- remain for this specific approved account. Preserve every other owner.
  delete from builder_feed_private.student_clip_reservations where owner_id=j.target_user_id;
  update public.account_deletion_requests set status='fulfilled',fulfilled_at=now() where id=j.request_id;
  update public.account_deletion_jobs set state='fulfilled',phase='verified',target_user_id=null,lease_token=null,lease_until=null,completed_at=now(),updated_at=now() where request_id=j.request_id;
end; $$;

revoke all on function public.account_deletion_storage_batch(uuid,uuid),public.finish_account_deletion_job(uuid,uuid) from public,anon,authenticated;
grant execute on function public.account_deletion_storage_batch(uuid,uuid),public.finish_account_deletion_job(uuid,uuid) to service_role;
