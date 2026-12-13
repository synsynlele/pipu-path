-- Shared composer entry. Reuse existing project record, guardian/clip
-- authorization, daily quota, upload-only storage ACL and removal lifecycle.
create function public.builder_feed_student_clip_begin_post(p_draft uuid)
returns text language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); added boolean:=false; object_path text;
begin
  if uid is null or p_draft is null then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text,821037));
  perform g.id from public.guardian_authorization_requests g
    where g.minor_user_id=uid and g.status='granted' order by g.id for update;
  if not builder_feed_private.student_clip_allowed(uid) then return null; end if;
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
  if object_path is null and added then
    delete from builder_feed_private.student_project_drafts where id=p_draft and owner_id=uid;
  end if;
  return object_path;
end $$;
revoke all on function public.builder_feed_student_clip_begin_post(uuid) from public,anon,authenticated,service_role;
grant execute on function public.builder_feed_student_clip_begin_post(uuid) to authenticated;
