-- The named Student Work operator still needs independent adult Feed
-- moderation authority. This only affects the pending-report queue, its
-- decisions, and the review-only media branch; it never enables normal
-- Student Work viewing, search, posting or participant registration.
create or replace function builder_feed_private.student_gallery_can_review()
returns boolean language sql stable set search_path='' as $$
  select public.builder_feed_can_review()
    and (builder_feed_private.student_gallery_participant_allowed(auth.uid())
      or builder_feed_private.student_gallery_operator_allowed(auth.uid()))
$$;
revoke all on function builder_feed_private.student_gallery_can_review() from public,anon,authenticated,service_role;
