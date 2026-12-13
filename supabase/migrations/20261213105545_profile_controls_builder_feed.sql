-- Feed handles are separate from app identity, workspace lookup, and Connect.
-- Existing Feed profile links use immutable UUIDs, so renaming does not break them.
create table builder_feed_private.profile_handles (
  owner_id uuid primary key references builder_feed_private.members(user_id) on delete cascade,
  handle text not null unique check (handle ~ '^[a-z][a-z0-9_]{2,29}$'),
  bio text not null default '' check (char_length(bio)<=120)
);
alter table builder_feed_private.profile_handles enable row level security;
revoke all on builder_feed_private.profile_handles from public,anon,authenticated,service_role;

-- Reserve a unique visible handle for each existing or newly enrolled member.
-- The reserved fallback format cannot be chosen as a new custom handle.
create function builder_feed_private.seed_profile_handle()
returns trigger language plpgsql security definer set search_path='' as $$
declare preferred text;
begin
  select lower(p.username::text) into preferred from public.profiles p where p.id=new.user_id;
  if preferred ~ '^[a-z][a-z0-9_]{2,29}$' and preferred !~ '^builder_[0-9a-f]{20}$' then
    insert into builder_feed_private.profile_handles(owner_id,handle) values(new.user_id,preferred) on conflict do nothing;
    if found then return new; end if;
  end if;
  loop
    insert into builder_feed_private.profile_handles(owner_id,handle)
      values(new.user_id,'builder_'||left(replace(gen_random_uuid()::text,'-',''),20))
      on conflict (handle) do nothing;
    if found then return new; end if;
  end loop;
end $$;
revoke all on function builder_feed_private.seed_profile_handle() from public,anon,authenticated,service_role;
create trigger builder_feed_member_handle after insert on builder_feed_private.members
for each row execute function builder_feed_private.seed_profile_handle();

insert into builder_feed_private.profile_handles(owner_id,handle)
select distinct on (lower(p.username::text)) m.user_id,lower(p.username::text)
  from builder_feed_private.members m join public.profiles p on p.id=m.user_id
  where lower(p.username::text) ~ '^[a-z][a-z0-9_]{2,29}$'
    and lower(p.username::text) !~ '^builder_[0-9a-f]{20}$'
  order by lower(p.username::text),m.user_id;
do $$
declare member_id uuid;
begin
  for member_id in select m.user_id from builder_feed_private.members m
    where not exists(select 1 from builder_feed_private.profile_handles h where h.owner_id=m.user_id)
  loop
    loop
      insert into builder_feed_private.profile_handles(owner_id,handle)
        values(member_id,'builder_'||left(replace(gen_random_uuid()::text,'-',''),20))
        on conflict (handle) do nothing;
      exit when found;
    end loop;
  end loop;
end $$;

create function builder_feed_private.profile_adult(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select builder_feed_private.eligible(p_user)
    and exists(select 1 from public.profiles p where p.id=p_user and not p.is_minor and not p.safeguarding_review_required)
$$;
revoke all on function builder_feed_private.profile_adult(uuid) from public,anon,authenticated,service_role;

create function public.builder_feed_update_profile(p_name text,p_photo boolean,p_handle text,p_bio text)
returns text language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); desired text:=lower(btrim(p_handle)); current_handle text;
begin
  if not builder_feed_private.profile_adult(uid) then return 'unavailable'; end if;
  if desired is null or desired !~ '^[a-z][a-z0-9_]{2,29}$'
    or p_bio is null or char_length(btrim(p_bio))>120
    or p_bio ~* '(https?://|www\.|@|[0-9][0-9 .+()/-]{6,}[0-9])'
    then return 'invalid'; end if;
  select h.handle into current_handle from builder_feed_private.profile_handles h where h.owner_id=uid for update;
  if not found then return 'unavailable'; end if;
  if desired <> current_handle and (desired ~ '^builder_[0-9a-f]{20}$'
    or desired in ('admin','administrator','mod','moderator','support','pipupath','pipupath_support'))
    then return 'invalid'; end if;

  begin
    update builder_feed_private.profile_handles
      set handle=desired,bio=btrim(p_bio) where owner_id=uid;
    -- Reuse the existing avatar ownership and display-name checks, rolling back on invalid input.
    if not public.builder_feed_save_card(p_name,p_photo) then
      raise exception using errcode='22023',message='Invalid Feed profile';
    end if;
  exception
    when unique_violation then return 'taken';
    when invalid_parameter_value then return 'invalid';
  end;
  return 'saved';
end $$;

create function public.builder_feed_follow_profile(p_builder uuid,p_enabled boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
  if p_enabled is null or p_builder=uid
    or not builder_feed_private.profile_adult(uid) or not builder_feed_private.profile_adult(p_builder)
    or not builder_feed_private.can_see(uid,p_builder)
    then return false; end if;
  if p_enabled then
    insert into builder_feed_private.follows(viewer,author) values(uid,p_builder) on conflict do nothing;
  else
    delete from builder_feed_private.follows where viewer=uid and author=p_builder;
  end if;
  return true;
end $$;

revoke all on function public.builder_feed_update_profile(text,boolean,text,text),
  public.builder_feed_follow_profile(uuid,boolean)
  from public,anon,authenticated,service_role;
grant execute on function public.builder_feed_update_profile(text,boolean,text,text),
  public.builder_feed_follow_profile(uuid,boolean)
  to authenticated;

create or replace function public.builder_feed_cards(p_users uuid[]) returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'handle',h.handle,
    'name',coalesce(nullif(c.display_name,''),h.handle),'photo',coalesce(c.show_photo,false))), '[]'::jsonb)
  from (select distinct id from unnest(p_users[1:12]) as t(id)) ids
  join public.profiles p on p.id=ids.id
  join builder_feed_private.profile_handles h on h.owner_id=p.id
  left join builder_feed_private.profile_cards c on c.owner_id=p.id
  where builder_feed_private.profile_adult(auth.uid()) and builder_feed_private.profile_adult(p.id)
    and builder_feed_private.can_see(auth.uid(),p.id)
$$;

create or replace function public.builder_feed_profile_stats(p_user uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select case when builder_feed_private.profile_adult(auth.uid()) and builder_feed_private.profile_adult(p_user)
    and builder_feed_private.can_see(auth.uid(),p_user) then jsonb_build_object(
    'bio',coalesce((select h.bio from builder_feed_private.profile_handles h where h.owner_id=p_user),''),
    'viewer_follows',exists(select 1 from builder_feed_private.follows f where f.viewer=auth.uid() and f.author=p_user),
    'followers',(select count(*) from builder_feed_private.follows f where f.author=p_user and builder_feed_private.can_see(auth.uid(),f.viewer)),
    'following',(select count(*) from builder_feed_private.follows f where f.viewer=p_user and builder_feed_private.can_see(auth.uid(),f.author)),
    'likes',(select count(*) from builder_feed_private.reactions r join builder_feed_private.posts p on r.post=p.id
      where p.author_id=p_user and not p.removed and r.kind='like')
  ) else null end
$$;

create or replace function public.builder_feed_search(p_query text) returns jsonb
language sql stable security definer set search_path='' as $$
  with q as (
    select lower(btrim(coalesce(p_query,''))) term,auth.uid() uid
    where builder_feed_private.profile_adult(auth.uid()) and char_length(btrim(p_query)) between 2 and 64
  ), builders as (
    select p.id,h.handle handle,coalesce(nullif(c.display_name,''),h.handle) name
    from q join builder_feed_private.members m on true join public.profiles p on p.id=m.user_id
    join builder_feed_private.profile_handles h on h.owner_id=p.id
    left join builder_feed_private.profile_cards c on c.owner_id=m.user_id
    where builder_feed_private.profile_adult(p.id) and builder_feed_private.can_see(q.uid,p.id)
      and ((char_length(ltrim(q.term,'@')) >= 2 and strpos(lower(h.handle),ltrim(q.term,'@'))>0) or strpos(lower(coalesce(c.display_name,'')),q.term)>0)
    order by (lower(h.handle)=ltrim(q.term,'@')) desc,h.handle,p.id limit 12
  ), builds as (
    select p.id,p.title,p.author_id author,h.handle
    from q join builder_feed_private.posts p on not p.removed
    join builder_feed_private.profile_handles h on h.owner_id=p.author_id
    where strpos(lower(p.title),q.term)>0 and builder_feed_private.can_see(q.uid,p.author_id)
      and not exists(select 1 from builder_feed_private.reports r where r.post=p.id and r.reporter=q.uid)
    order by p.created_at desc,p.id desc limit 12
  )
  select jsonb_build_object('builders',coalesce((select jsonb_agg(to_jsonb(b)) from builders b),'[]'::jsonb),
    'builds',coalesce((select jsonb_agg(to_jsonb(p)) from builds p),'[]'::jsonb))
$$;

create or replace function public.builder_feed_list(p_following boolean default false, p_offset integer default 0, p_builder uuid default null, p_post uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
  if not builder_feed_private.eligible(uid) then
    return jsonb_build_object('access',false,'posts','[]'::jsonb);
  end if;
  return jsonb_build_object('access',true,'posts',coalesce((
    select jsonb_agg(jsonb_build_object(
      'id',p.id,'author',p.author_id,'handle',coalesce((select h.handle from builder_feed_private.profile_handles h where h.owner_id=p.author_id),p.handle),'title',p.title,'caption',p.caption,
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
        select r.created_at, rh.handle reposted_by from builder_feed_private.reposts r
        join builder_feed_private.follows f on f.author=r.author and f.viewer=uid
        join builder_feed_private.profile_handles rh on rh.owner_id=r.author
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

create or replace function public.builder_feed_comments(p_post uuid,p_focus uuid default null) returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.username,'body',c.body,'mine',c.author=auth.uid()) order by (c.id=p_focus) desc nulls last,c.created_at desc,c.id),'[]'::jsonb)
  from (
    select x.*,h.handle as username from builder_feed_private.comments x
    join builder_feed_private.profile_handles h on h.owner_id=x.author
    join builder_feed_private.posts b on b.id=x.post
    where x.post=p_post and not b.removed and not x.moderation_hidden
    and builder_feed_private.can_see(auth.uid(),b.author_id)
    and builder_feed_private.can_see(auth.uid(),x.author)
    and not exists(select 1 from builder_feed_private.comment_reports r where r.comment=x.id and r.reporter=auth.uid())
    order by (x.id=p_focus) desc nulls last,x.created_at desc,x.id limit 30
  ) c
$$;

create or replace function public.builder_feed_activity() returns jsonb
language sql stable security definer set search_path='' as $$
  with me as (select auth.uid() id where builder_feed_private.eligible(auth.uid())),
  own as (
    select b.id,b.title,m.id owner from me m join builder_feed_private.posts b on b.author_id=m.id
    where not b.removed
  ), events as (
    select 'like' kind,p.id post,p.title,null::uuid comment,r.viewer actor,r.created_at happened,p.owner
    from own p join builder_feed_private.reactions r on r.post=p.id
    where r.kind='like' and r.created_at>=now()-interval '30 days'
    union all
    select 'repost',p.id,p.title,null,r.author,r.created_at,p.owner
    from own p join builder_feed_private.reposts r on r.post=p.id
    where r.created_at>=now()-interval '30 days'
    union all
    select 'comment',p.id,p.title,c.id,c.author,c.created_at,p.owner
    from own p join builder_feed_private.comments c on c.post=p.id
    where c.created_at>=now()-interval '30 days' and not c.moderation_hidden
    and not exists(select 1 from builder_feed_private.comment_reports r where r.comment=c.id and r.reporter=p.owner)
    union all
    select 'follow',null,null,null,f.viewer,f.created_at,m.id
    from me m join builder_feed_private.follows f on f.author=m.id
    where f.created_at>=now()-interval '30 days'
  ), visible as (
    select e.*,coalesce(nullif(c.display_name,''),h.handle) name
    from events e join builder_feed_private.profile_handles h on h.owner_id=e.actor
    left join builder_feed_private.profile_cards c on c.owner_id=e.actor
    where e.actor<>e.owner and builder_feed_private.can_see(e.owner,e.actor)
  ), groups as (
    select kind,post,title,null::uuid comment,null::uuid actor,max(happened) happened,count(*) total,
      (array_agg(name order by happened desc,actor))[1:10] names
    from visible where kind='like' group by kind,post,title
    union all
    select kind,post,title,comment,actor,happened,1,array[name] from visible where kind<>'like'
  )
  select coalesce(jsonb_agg(to_jsonb(g) order by happened desc,kind,post,actor,comment),'[]'::jsonb)
  from (select * from groups order by happened desc,kind,post,actor,comment limit 40) g
$$;

create or replace function public.builder_feed_engagement(p_post uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'views',(select count(*) from builder_feed_private.reactions r where r.post=b.id and r.kind='view'),
    'likes',(select count(*) from builder_feed_private.reactions r where r.post=b.id and r.kind='like'),
    'people',case when b.author_id=auth.uid() then coalesce((
      select jsonb_agg(to_jsonb(person) order by person.happened desc,person.id) from (
        select p.id,h.handle handle,coalesce(nullif(c.display_name,''),h.handle) name,r.created_at happened
        from builder_feed_private.reactions r join public.profiles p on p.id=r.viewer
        join builder_feed_private.profile_handles h on h.owner_id=p.id
        left join builder_feed_private.profile_cards c on c.owner_id=p.id
        where r.post=b.id and r.kind='like' and r.viewer<>b.author_id and p.username is not null
          and builder_feed_private.can_see(auth.uid(),r.viewer)
        order by r.created_at desc,p.id limit 20
      ) person
    ),'[]'::jsonb) else '[]'::jsonb end
  )
  from builder_feed_private.posts b
  where b.id=p_post and not b.removed and builder_feed_private.can_see(auth.uid(),b.author_id)
    and not exists(select 1 from builder_feed_private.reports r where r.post=b.id and r.reporter=auth.uid())
$$;

