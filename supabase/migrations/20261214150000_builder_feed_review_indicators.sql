-- Expose only review permissions and pending indicators. The underlying
-- queues remain responsible for visibility, expiry and reviewer authority.
create function public.builder_feed_review_indicators()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  can_report boolean := public.builder_feed_can_review();
  can_consent boolean := builder_feed_private.student_gallery_operator_allowed(auth.uid());
begin
  if not can_report and not can_consent then return null; end if;
  return jsonb_build_object(
    'reports', case when can_report then (
      coalesce(jsonb_array_length(public.builder_feed_report_queue()),0)
      + coalesce(jsonb_array_length(public.builder_feed_comment_report_queue()),0)
      + coalesce(jsonb_array_length(public.builder_feed_student_gallery_report_queue()),0)
    ) > 0 else null end,
    'consent', case when can_consent then
      coalesce(jsonb_array_length(public.builder_feed_shared_guardian_queue(0,false)),0) > 0
      else null end,
    'legacyConsent', case when can_consent then
      coalesce(jsonb_array_length(public.builder_feed_on_device_guardian_queue(0,false)),0) > 0
      else null end
  );
end $$;
revoke all on function public.builder_feed_review_indicators() from public,anon,authenticated;
grant execute on function public.builder_feed_review_indicators() to authenticated;
