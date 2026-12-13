-- Parallel to legacy guardian accounts. A name and acknowledgement only
-- create a request. An authorised KAEC operator must verify independently.
alter table builder_feed_private.student_project_settings
  add column guardian_on_device_open boolean not null default false;
create table builder_feed_private.student_guardian_on_device (
  student uuid primary key references public.profiles(id) on delete cascade,
  request_id uuid not null unique default gen_random_uuid(),
  pending_name text,
  acknowledged_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending','approved','declined','withdrawn')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  expires_at timestamptz,
  check ((status='pending')=(pending_name is not null)),
  check (status<>'approved' or (reviewed_at is not null and expires_at>reviewed_at))
);
alter table builder_feed_private.student_guardian_on_device enable row level security;
revoke all on builder_feed_private.student_guardian_on_device from public,anon,authenticated,service_role;

create function builder_feed_private.student_guardian_on_device_eligible(p_student uuid)
returns boolean language sql stable set search_path='' as $$
  select exists(select 1 from builder_feed_private.student_project_settings where singleton and guardian_on_device_open)
    and exists(select 1 from public.profiles p join auth.users u on u.id=p.id
      where p.id=p_student and p.is_minor and p.age_band in ('13_15','16_17')
        and p.account_status='active' and p.deleted_at is null and not p.safeguarding_review_required
        and u.deleted_at is null and u.email_confirmed_at is not null and coalesce(u.banned_until<=now(),true)
        and exists(select 1 from public.onboarding_checkpoints o where o.user_id=p.id and o.status='completed'))
$$;
revoke all on function builder_feed_private.student_guardian_on_device_eligible(uuid) from public,anon,authenticated,service_role;

create function public.builder_feed_on_device_guardian_status()
returns text language sql stable security definer set search_path='' as $$
  select case when not builder_feed_private.student_guardian_on_device_eligible(auth.uid()) then 'unavailable'
  else coalesce((select case
    when x.status='approved' and x.expires_at<=now() then 'expired'
    when x.status='pending' and x.acknowledged_at<=now()-interval '14 days' then 'expired'
    else x.status end
    from builder_feed_private.student_guardian_on_device x where x.student=auth.uid()),'ready') end
$$;

create function public.builder_feed_on_device_guardian_request(p_name text,p_notice text,p_withdraw boolean default false)
returns boolean language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); name text:=btrim(p_name);
begin
  if actor is null or p_withdraw is null then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,821037));
  if p_withdraw then
    update builder_feed_private.student_guardian_on_device set status='withdrawn',pending_name=null
      where student=actor and status in ('pending','approved');
    return found;
  end if;
  if not builder_feed_private.student_guardian_on_device_eligible(actor)
    or p_notice is distinct from 'guardian-on-device-student-feed-v1'
    or name is null or char_length(name) not between 2 and 120
    or name ~ '[[:cntrl:][:digit:]@/:]' or name !~ '[[:alpha:]]' then return false; end if;
  insert into builder_feed_private.student_guardian_on_device(student,pending_name) values(actor,name)
  on conflict(student) do update set request_id=gen_random_uuid(),pending_name=excluded.pending_name,
    acknowledged_at=now(),status='pending',reviewed_at=null,reviewed_by=null,expires_at=null
    where (student_guardian_on_device.status='pending' and student_guardian_on_device.acknowledged_at<=now()-interval '14 days')
      or (student_guardian_on_device.status='approved' and student_guardian_on_device.expires_at<=now())
      or (student_guardian_on_device.status in ('declined','withdrawn') and student_guardian_on_device.acknowledged_at<=now()-interval '1 hour');
  return found;
end $$;

-- Only pending entries still within the review window include the name.
create function public.builder_feed_on_device_guardian_queue(p_offset integer default 0,p_approved boolean default false)
returns jsonb language sql stable security definer set search_path='' as $$
  select case when not builder_feed_private.student_gallery_operator_allowed(auth.uid()) then null
    when not exists(select 1 from builder_feed_private.student_project_settings where singleton and guardian_on_device_open) then null
    else coalesce((select jsonb_agg(to_jsonb(result)) from (
      select x.request_id,x.pending_name,p.username::text as student_handle
      from builder_feed_private.student_guardian_on_device x join public.profiles p on p.id=x.student
      where (not p_approved and x.status='pending' and x.acknowledged_at>now()-interval '14 days')
        or (p_approved and x.status='approved' and x.expires_at>now())
      order by x.acknowledged_at,x.request_id limit 20 offset greatest(0,least(coalesce(p_offset,0),980))
    ) result),'[]'::jsonb) end
$$;

create function public.builder_feed_on_device_guardian_review(p_request uuid,p_choice text,p_verified boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); target uuid;
begin
  if not builder_feed_private.student_gallery_operator_allowed(actor)
    or p_choice is null or p_choice not in ('approve','decline','revoke') then return false; end if;
  select x.student into target from builder_feed_private.student_guardian_on_device x where x.request_id=p_request;
  if target is null or target=actor then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(target::text,821037));
  if not builder_feed_private.student_gallery_operator_allowed(actor) then return false; end if;
  if p_choice='approve' and (p_verified is not true or not builder_feed_private.student_guardian_on_device_eligible(target))
    then return false; end if;
  update builder_feed_private.student_guardian_on_device
    set status=case p_choice when 'approve' then 'approved' when 'decline' then 'declined' else 'withdrawn' end,
        pending_name=null,reviewed_at=now(), reviewed_by=actor,
        expires_at=case when p_choice='approve' then now()+interval '365 days' else null end
    where student=target and request_id=p_request and
      ((p_choice='revoke' and status='approved') or
       (p_choice<>'revoke' and status='pending' and acknowledged_at>now()-interval '14 days'));
  return found;
end $$;

revoke all on function public.builder_feed_on_device_guardian_status(),
  public.builder_feed_on_device_guardian_request(text,text,boolean),
  public.builder_feed_on_device_guardian_queue(integer,boolean),
  public.builder_feed_on_device_guardian_review(uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.builder_feed_on_device_guardian_status(),
  public.builder_feed_on_device_guardian_request(text,text,boolean),
  public.builder_feed_on_device_guardian_queue(integer,boolean),
  public.builder_feed_on_device_guardian_review(uuid,text,boolean) to authenticated;

create or replace function builder_feed_private.student_gallery_authorized_since(p_student uuid)
returns timestamptz language sql stable set search_path='' as $$
  select least(
    (select max(v.verified_at) from builder_feed_private.student_gallery_permissions v
      join public.guardian_authorization_requests g on g.id=v.guardian_link
      join builder_feed_private.student_gallery_reviews r on r.receipt=v.review_receipt and r.guardian_link=g.id
      where p_student is not null
        and v.guardian_link in (select builder_feed_private.student_project_live_links(null,p_student))
        and v.decision='approved' and r.decision='approved' and v.withdrawn_at is null
        and v.verified_at>=g.granted_at and v.verified_at<=now() and v.expires_at>now() and r.expires_at>now()),
    (select x.reviewed_at from builder_feed_private.student_guardian_on_device x
     where x.student=p_student and x.status='approved' and x.reviewed_at<=now() and x.expires_at>now()
       and builder_feed_private.student_guardian_on_device_eligible(p_student)
       and not exists(select 1 from public.guardian_authorization_requests g
         left join builder_feed_private.student_gallery_permissions v on v.guardian_link=g.id
         where g.minor_user_id=p_student and
           (g.revoked_at is not null or v.withdrawn_at is not null or v.decision in ('declined','revoked'))))
  )
$$;

-- Delete the submitted name once the pending request expires, even if nobody
-- reopens the account. Decided and withdrawn requests are scrubbed immediately.
create function builder_feed_private.expire_student_guardian_on_device_names()
returns void language sql set search_path='' as $$
  update builder_feed_private.student_guardian_on_device
    set status='declined',pending_name=null
    where status='pending' and acknowledged_at<=now()-interval '14 days'
$$;
revoke all on function builder_feed_private.expire_student_guardian_on_device_names()
  from public,anon,authenticated,service_role;
do $$
begin
  if to_regprocedure('cron.schedule(text,text,text)') is not null then
    perform cron.schedule('pipupath-guardian-name-expiry','23 3 * * *',
      'select builder_feed_private.expire_student_guardian_on_device_names()');
  end if;
end $$;
