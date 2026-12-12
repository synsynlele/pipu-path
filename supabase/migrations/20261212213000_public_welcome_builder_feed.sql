-- Nothing is published by applying this migration.
create table builder_feed_private.welcome_clips (
  post uuid primary key references builder_feed_private.posts(id) on delete cascade,
  shared_at timestamptz not null default now()
);
alter table builder_feed_private.welcome_clips enable row level security;
revoke all on builder_feed_private.welcome_clips from public, anon, authenticated;

create function builder_feed_private.welcome_eligible(p_user uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select builder_feed_private.eligible(p_user) and exists(
    select 1 from public.profiles p
    where p.id=p_user and not p.is_minor and not p.safeguarding_review_required
  )
$$;
revoke all on function builder_feed_private.welcome_eligible(uuid) from public, anon, authenticated;

create function public.builder_feed_share_welcome(p_post uuid,p_share boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid();
begin
  if uid is null or p_share is null then return false; end if;
  perform 1 from builder_feed_private.posts p
    where p.id=p_post and p.author_id=uid for update;
  if not found then return false; end if;
  if not p_share then
    delete from builder_feed_private.welcome_clips where post=p_post;
    return true;
  end if;
  if not builder_feed_private.welcome_eligible(uid) or exists(
    select 1 from builder_feed_private.posts p where p.id=p_post and p.removed
  ) then return false; end if;
  insert into builder_feed_private.welcome_clips(post) values (p_post)
    on conflict (post) do nothing;
  return true;
end $$;
revoke all on function public.builder_feed_share_welcome(uuid,boolean) from public, anon, authenticated;
grant execute on function public.builder_feed_share_welcome(uuid,boolean) to authenticated;

create function public.builder_feed_my_welcome_settings(p_posts uuid[])
returns jsonb language sql stable security definer set search_path='' as $$
  select case when auth.uid() is not null then
    jsonb_build_object(
      'can_share', builder_feed_private.welcome_eligible(auth.uid()),
      'posts', coalesce(jsonb_agg(p.id) filter (where w.post is not null),'[]'::jsonb)
    )
  end
  from builder_feed_private.posts p
  left join builder_feed_private.welcome_clips w on w.post=p.id
  where p.author_id=auth.uid() and not p.removed
    and cardinality(p_posts)<=8 and p.id=any(p_posts)
$$;
revoke all on function public.builder_feed_my_welcome_settings(uuid[]) from public, anon, authenticated;
grant execute on function public.builder_feed_my_welcome_settings(uuid[]) to authenticated;

-- Public web requests use a server-side, bounded lookup. No anonymous access
-- to the table, RPC, bucket, author details, comments, or private post records.
create function public.builder_feed_welcome_list(p_post uuid default null)
returns table (id uuid,title text,object_path text)
language sql stable security definer set search_path='' as $$
  select b.id,b.title,b.author_id::text||'/'||b.id::text
  from builder_feed_private.welcome_clips w
  join builder_feed_private.posts b on b.id=w.post
  left join builder_feed_private.report_reviews v on v.post=b.id
  where (p_post is null or b.id=p_post) and not b.removed
    and builder_feed_private.welcome_eligible(b.author_id)
    and not exists (
      select 1 from builder_feed_private.reports r
      where r.post=b.id and (v.reviewed_at is null or r.created_at>v.reviewed_at)
    )
  order by w.shared_at desc,b.id limit 8
$$;
revoke all on function public.builder_feed_welcome_list(uuid) from public, anon, authenticated;
grant execute on function public.builder_feed_welcome_list(uuid) to service_role;
