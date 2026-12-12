-- Keep public enumeration bounded; only the app's server can call this.
create index builder_feed_welcome_order_idx
  on builder_feed_private.welcome_clips (shared_at desc,post desc);

create function public.builder_feed_welcome_page(
  p_before_at timestamptz default null,p_before_id uuid default null
) returns table (id uuid,title text,object_path text,shared_at timestamptz)
language sql stable security definer set search_path='' as $$
  select b.id,b.title,b.author_id::text||'/'||b.id::text,w.shared_at
  from builder_feed_private.welcome_clips w
  join builder_feed_private.posts b on b.id=w.post
  left join builder_feed_private.report_reviews v on v.post=b.id
  where not b.removed and builder_feed_private.welcome_eligible(b.author_id)
    and ((p_before_at is null and p_before_id is null)
      or (w.shared_at,w.post)<(p_before_at,p_before_id))
    and not exists (
      select 1 from builder_feed_private.reports r
      where r.post=b.id and (v.reviewed_at is null or r.created_at>v.reviewed_at)
    )
  order by w.shared_at desc,w.post desc limit 9
$$;
revoke all on function public.builder_feed_welcome_page(timestamptz,uuid) from public, anon, authenticated;
grant execute on function public.builder_feed_welcome_page(timestamptz,uuid) to service_role;
