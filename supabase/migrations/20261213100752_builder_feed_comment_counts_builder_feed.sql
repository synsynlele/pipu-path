-- Match the visible comment thread without fetching comment bodies or applying its 30-row limit.
-- Replace in place to preserve the existing execute grants and feed visibility rules.
create or replace function public.builder_feed_list(p_following boolean default false, p_offset integer default 0, p_builder uuid default null, p_post uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
  if not builder_feed_private.eligible(uid) then
    return jsonb_build_object('access',false,'posts','[]'::jsonb);
  end if;
  return jsonb_build_object('access',true,'posts',coalesce((
    select jsonb_agg(jsonb_build_object(
      'id',p.id,'author',p.author_id,'handle',p.handle,'title',p.title,'caption',p.caption,
      'liked',exists(select 1 from builder_feed_private.reactions r where r.post=p.id and r.viewer=uid and r.kind='like'),
      'viewed',exists(select 1 from builder_feed_private.reactions r where r.post=p.id and r.viewer=uid and r.kind='view'),
      'reposted',exists(select 1 from builder_feed_private.reposts x where x.post=p.id and x.author=uid),
      'reshared_by',p.reposted_by,
      'following',exists(select 1 from builder_feed_private.follows f where f.viewer=uid and f.author=p.author_id),
      'likes',(select count(*) from builder_feed_private.reactions r where r.post=p.id and r.kind='like'),
      'comment_count',(
        select count(*) from builder_feed_private.comments c
        join public.profiles profile on profile.id=c.author
        where c.post=p.id and not c.moderation_hidden
        and builder_feed_private.can_see(uid,c.author)
        and not exists(select 1 from builder_feed_private.comment_reports r where r.comment=c.id and r.reporter=uid)
      ),
      'views',(select count(*) from builder_feed_private.reactions r where r.post=p.id and r.kind='view')
    ) order by p.sort_time desc,p.id desc) from (
      select b.*, reshared.reposted_by, greatest(b.created_at,reshared.created_at) sort_time
      from builder_feed_private.posts b
      left join lateral (
        select r.created_at, profile.username::text reposted_by from builder_feed_private.reposts r
        join builder_feed_private.follows f on f.author=r.author and f.viewer=uid
        join public.profiles profile on profile.id=r.author
        where p_following and p_builder is null and r.post=b.id and builder_feed_private.can_see(uid,r.author)
        order by r.created_at desc,r.author limit 1
      ) reshared on true
      where not b.removed and builder_feed_private.can_see(uid,b.author_id)
      and not exists(select 1 from builder_feed_private.reports r where r.post=b.id and r.reporter=uid)
      and (p_builder is null or p_builder=b.author_id)
      and (p_post is null or (b.id=p_post and (b.author_id=uid or b.author_id=p_builder)))
      and (not p_following or reshared.reposted_by is not null or exists(select 1 from builder_feed_private.follows f where f.viewer=uid and f.author=b.author_id))
      order by sort_time desc,b.id desc limit 9 offset greatest(0,least(coalesce(p_offset,0),960))
    ) p
  ),'[]'::jsonb));
end $$;
