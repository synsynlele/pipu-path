-- A report hides the clip for its reporter. A moderator's disposition
-- is required to hide a shared clip for other viewers.
drop index builder_feed_private.student_gallery_one_pending_idx;
create unique index student_gallery_pending_per_reporter_idx
  on builder_feed_private.student_gallery_reports(draft,reporter) where reviewed_at is null;

create or replace function builder_feed_private.student_gallery_held(p_draft uuid)
returns boolean language sql stable set search_path='' as $$
  select exists(select 1 from builder_feed_private.student_gallery_reports
    where draft=p_draft and reviewed_at is not null and disposition='hide')
$$;
create or replace function builder_feed_private.student_gallery_can_watch(p_draft uuid,p_viewer uuid)
returns boolean language sql stable set search_path='' as $$
  select builder_feed_private.student_gallery_may_view(p_viewer) and exists(
    select 1 from builder_feed_private.student_gallery_posts s
    join builder_feed_private.student_project_drafts d on d.id=s.draft
    join builder_feed_private.student_clip_reservations m on m.draft_id=d.id and m.owner_id=d.owner_id
    where s.draft=p_draft and m.removal_started_at is null
      and s.shared_at>=builder_feed_private.student_gallery_authorized_since(d.owner_id)
      and builder_feed_private.student_clip_allowed(d.owner_id)
      and not builder_feed_private.student_gallery_held(d.id)
      and not exists (
        select 1 from builder_feed_private.student_gallery_reports r
        where r.draft=d.id and r.reporter=p_viewer and r.reviewed_at is null
      )
      and not exists(select 1 from public.builder_blocks b
        where (b.blocker_id=p_viewer and b.blocked_id=d.owner_id)
           or (b.blocker_id=d.owner_id and b.blocked_id=p_viewer))
      and exists(select 1 from storage.objects o
        where o.bucket_id='student-project-clips' and o.name=m.owner_id::text||'/'||m.draft_id::text)
  )
$$;
create or replace function public.builder_feed_student_gallery_report(p_draft uuid,p_reason text)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
  if uid is null or p_reason is null or p_reason not in ('private_info','unsafe','other')
    or not builder_feed_private.student_gallery_can_watch(p_draft,uid)
    or exists(select 1 from builder_feed_private.student_project_drafts where id=p_draft and owner_id=uid)
  then return false; end if;
  insert into builder_feed_private.student_gallery_reports(draft,reporter,reason) values(p_draft,uid,p_reason)
    on conflict(draft,reporter) where reviewed_at is null do nothing;
  return found;
end $$;
