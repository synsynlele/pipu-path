-- Shared composer entry. Reuse existing project record, guardian/clip
-- authorization, daily quota, upload-only storage ACL and removal lifecycle.
alter table builder_feed_private.student_clip_reservations
  add column quick_composer boolean not null default false;

create function builder_feed_private.student_quick_clip_allowed(p_user uuid)
returns boolean language sql stable set search_path='' as $$
  select builder_feed_private.student_clip_allowed(p_user)
    and builder_feed_private.student_gallery_authorized_since(p_user) is not null
$$;
revoke all on function builder_feed_private.student_quick_clip_allowed(uuid) from public,anon,authenticated,service_role;

create function public.builder_feed_student_clip_begin_post(p_draft uuid)
returns text language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); added boolean:=false; object_path text;
begin
  if uid is null or p_draft is null then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text,821037));
  perform g.id from public.guardian_authorization_requests g
    where g.minor_user_id=uid and g.status='granted' order by g.id for update;
  if not builder_feed_private.student_quick_clip_allowed(uid) then return null; end if;
  if not exists(select 1 from builder_feed_private.student_project_drafts
    where id=p_draft and owner_id=uid) then
    if (select count(*) from builder_feed_private.student_project_drafts where owner_id=uid)>=20
      then return null; end if;
    insert into builder_feed_private.student_project_drafts(id,owner_id,title,tried,changed)
      values(p_draft,uid,'My project clip','No private notes added.','No private notes added.')
      on conflict(id) do nothing;
    added := found;
    if not added then return null; end if;
  end if;
  object_path:=public.builder_feed_student_clip_reserve(p_draft);
  if object_path is null then
    if added then
      delete from builder_feed_private.student_project_drafts where id=p_draft and owner_id=uid;
    end if;
  else
    update builder_feed_private.student_clip_reservations set quick_composer=true
      where draft_id=p_draft and owner_id=uid;
  end if;
  return object_path;
end $$;
revoke all on function public.builder_feed_student_clip_begin_post(uuid) from public,anon,authenticated,service_role;
grant execute on function public.builder_feed_student_clip_begin_post(uuid) to authenticated;

-- Recheck current consent for a quick-post reservation whenever Storage or owner playback is requested.
create or replace function public.builder_feed_student_clip_storage_insert(p_name text)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); upload_path text[]:=string_to_array(p_name,'/');
begin
  if uid is null or not builder_feed_private.student_clip_allowed(uid)
    or coalesce(array_length(upload_path,1),0)<>2 or upload_path[1] is distinct from uid::text
    or upload_path[2]!~'^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  then return false; end if;
  perform 1 from builder_feed_private.student_clip_reservations m
    where m.draft_id=upload_path[2]::uuid and m.owner_id=uid
      and m.removal_started_at is null and m.reserved_at>now()-interval '10 minutes'
      and (not m.quick_composer or builder_feed_private.student_quick_clip_allowed(uid))
    for update;
  return found;
end $$;
create or replace function public.builder_feed_student_clip_preview(p_draft uuid)
returns text language sql stable security definer set search_path='' as $$
  select m.owner_id::text||'/'||m.draft_id::text from builder_feed_private.student_clip_reservations m
  where m.draft_id=p_draft and m.owner_id=auth.uid() and m.removal_started_at is null
    and builder_feed_private.student_clip_allowed(auth.uid())
    and (not m.quick_composer or builder_feed_private.student_quick_clip_allowed(auth.uid()))
    and not builder_feed_private.student_gallery_held(m.draft_id)
    and exists(select 1 from storage.objects o
      where o.bucket_id='student-project-clips' and o.name=m.owner_id::text||'/'||m.draft_id::text)
$$;
create or replace function public.builder_feed_student_mine(p_include_drafts boolean default true)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('allowed',state.allowed,
    'clips_allowed',case when p_include_drafts then builder_feed_private.student_clip_allowed(auth.uid()) else false end,
    'quick_clips_allowed',builder_feed_private.student_quick_clip_allowed(auth.uid()),
    'gallery_allowed',builder_feed_private.student_gallery_may_view(auth.uid()),
    'has_saved',exists(select 1 from builder_feed_private.student_project_drafts d where d.owner_id=auth.uid()),
    'drafts',case when state.allowed and p_include_drafts is true then coalesce((
      select jsonb_agg(jsonb_build_object('id',d.id,'title',d.title,'tried',d.tried,'changed',d.changed,
        'has_clip',public.builder_feed_student_clip_preview(d.id) is not null,
        'clip_held',builder_feed_private.student_gallery_held(d.id),
        'gallery_shared',builder_feed_private.student_gallery_can_watch(d.id,auth.uid()),
        'clip_removal_pending',coalesce(m.removal_started_at is not null,false)) order by d.created_at desc,d.id)
      from builder_feed_private.student_project_drafts d
      left join builder_feed_private.student_clip_reservations m on m.draft_id=d.id
      where d.owner_id=auth.uid()
    ),'[]'::jsonb) else '[]'::jsonb end)
  from (select builder_feed_private.student_project_drafts_allowed(auth.uid()) allowed) state
$$;
