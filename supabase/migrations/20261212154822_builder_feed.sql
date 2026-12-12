-- A closed, explicitly enrolled pilot. Applying the migration alone opens nothing.
create schema if not exists builder_feed_private;
revoke all on schema builder_feed_private from public, anon, authenticated;
create table builder_feed_private.members (
  user_id uuid primary key references public.profiles(id) on delete cascade
);
create table builder_feed_private.uploads (
  id uuid primary key,
  owner uuid not null references public.profiles(id) on delete cascade,
  reserved_at timestamptz not null default now()
);
create index builder_feed_upload_owner_idx on builder_feed_private.uploads(owner,reserved_at desc);
alter table builder_feed_private.uploads enable row level security;
create table builder_feed_private.posts (
  id uuid primary key,
  author_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 90),
  caption text not null check (char_length(caption) between 1 and 350),
  handle text not null check (handle ~ '^[a-z][a-z0-9_]{2,29}$'),
  created_at timestamptz not null default now(),
  removed boolean not null default false
);
create index builder_feed_latest_idx on builder_feed_private.posts (created_at desc,id desc) where not removed;
create index builder_feed_author_idx on builder_feed_private.posts (author_id,created_at desc);
create table builder_feed_private.follows (
  viewer uuid references public.profiles(id) on delete cascade,
  author uuid references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(viewer,author), check(viewer <> author)
);
create table builder_feed_private.reactions (
  post uuid references builder_feed_private.posts(id) on delete cascade,
  viewer uuid references public.profiles(id) on delete cascade,
  kind text check (kind in ('like','view')),
  created_at timestamptz not null default now(),
  primary key (post,viewer,kind)
);
create table builder_feed_private.reports (
  post uuid references builder_feed_private.posts(id) on delete cascade,
  reporter uuid references public.profiles(id) on delete cascade,
  reason text not null check (reason in ('private_info','harassment','unsafe','other')),
  created_at timestamptz not null default now(),
  primary key(post,reporter)
);
create table builder_feed_private.reposts (
  post uuid references builder_feed_private.posts(id) on delete cascade,
  author uuid references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(post,author)
);
create index builder_feed_repost_author_idx on builder_feed_private.reposts(author,created_at desc);
create table builder_feed_private.comments (
  id uuid primary key default gen_random_uuid(),
  post uuid not null references builder_feed_private.posts(id) on delete cascade,
  author uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 240),
  created_at timestamptz not null default now()
);
create index builder_feed_comment_post_idx on builder_feed_private.comments(post,created_at desc);
create index builder_feed_comment_author_idx on builder_feed_private.comments(author,created_at desc);
create table builder_feed_private.comment_reports (
  comment uuid references builder_feed_private.comments(id) on delete cascade,
  reporter uuid references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(comment,reporter)
);
alter table builder_feed_private.reposts enable row level security;
alter table builder_feed_private.comments enable row level security;
alter table builder_feed_private.comment_reports enable row level security;
alter table builder_feed_private.members enable row level security;
alter table builder_feed_private.posts enable row level security;
alter table builder_feed_private.follows enable row level security;
alter table builder_feed_private.reactions enable row level security;
alter table builder_feed_private.reports enable row level security;

create function builder_feed_private.eligible(p_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from builder_feed_private.members m
    join public.profiles p on p.id=m.user_id
    join public.onboarding_checkpoints o on o.user_id=m.user_id
    where m.user_id=p_id and p.account_status='active' and p.deleted_at is null
    and p.age_band in ('18_24','25_plus') and o.status='completed'
  )
$$;
create function builder_feed_private.can_see(p_viewer uuid,p_author uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select builder_feed_private.eligible(p_viewer) and builder_feed_private.eligible(p_author)
  and not exists(select 1 from public.builder_blocks b
    where (b.blocker_id=p_viewer and b.blocked_id=p_author) or (b.blocker_id=p_author and b.blocked_id=p_viewer))
$$;
revoke all on all functions in schema builder_feed_private from public, anon, authenticated;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('builder-clips','builder-clips',false,6291456,array['video/mp4','video/webm']);
-- Helpers used by storage policies reveal only the caller's access to this object.
create function public.builder_feed_upload_allowed(p_name text) returns boolean
language sql stable security definer set search_path='' as $$
  select builder_feed_private.eligible(auth.uid())
    and exists(select 1 from builder_feed_private.uploads u
      where u.owner=auth.uid() and p_name=u.owner::text||'/'||u.id::text
      and u.reserved_at>now()-interval '30 minutes')
$$;
create function public.builder_feed_object_visible(p_name text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from builder_feed_private.posts p
    where p_name=p.author_id::text||'/'||p.id::text and not p.removed
      and builder_feed_private.can_see(auth.uid(),p.author_id))
$$;
create policy builder_feed_insert on storage.objects for insert to authenticated
with check(bucket_id='builder-clips' and public.builder_feed_upload_allowed(name));
create policy builder_feed_read on storage.objects for select to authenticated
using(bucket_id='builder-clips' and (public.builder_feed_object_visible(name)
  or (storage.foldername(name))[1]=auth.uid()::text));
create policy builder_feed_delete on storage.objects for delete to authenticated
using(bucket_id='builder-clips' and (storage.foldername(name))[1]=auth.uid()::text
  and not public.builder_feed_object_visible(name));

create function public.builder_feed_list(p_following boolean default false, p_offset integer default 0, p_builder uuid default null, p_post uuid default null)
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

create function public.builder_feed_reserve(p_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
  if not builder_feed_private.eligible(uid) then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
  if (select count(*) from builder_feed_private.uploads where owner=uid and reserved_at>now()-interval '1 day')>=5 then return false; end if;
  insert into builder_feed_private.uploads(id,owner) values(p_id,uid);
  return true;
end $$;

create function public.builder_feed_publish(p_id uuid,p_title text,p_caption text) returns boolean
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
  if not builder_feed_private.eligible(uid) or not exists(
    select 1 from storage.objects where bucket_id='builder-clips' and name=uid::text||'/'||p_id::text
  ) then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
  if (select count(*) from builder_feed_private.posts where author_id=uid and created_at>now()-interval '1 day')>=5 then return false; end if;
  insert into builder_feed_private.posts(id,author_id,handle,title,caption)
    select p_id,uid,username::text,btrim(p_title),btrim(p_caption) from public.profiles where id=uid and username is not null;
  return found;
end $$;

create function public.builder_feed_action(p_kind text,p_id uuid,p_enabled boolean default true,p_reason text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); aid uuid;
begin
  if not builder_feed_private.eligible(uid) then return false; end if;
  select author_id into aid from builder_feed_private.posts where id=p_id and not removed;
  if aid is null or not builder_feed_private.can_see(uid,aid) then return false; end if;
  if p_kind='follow' and aid<>uid then
    if p_enabled then insert into builder_feed_private.follows(viewer,author) values(uid,aid) on conflict do nothing;
    else delete from builder_feed_private.follows where viewer=uid and author=aid; end if;
  elsif p_kind='repost' and aid<>uid then
    if p_enabled then insert into builder_feed_private.reposts(post,author) values(p_id,uid) on conflict do nothing;
    else delete from builder_feed_private.reposts where post=p_id and author=uid; end if;
  elsif p_kind in ('like','view') then
    if p_enabled then insert into builder_feed_private.reactions(post,viewer,kind) values(p_id,uid,p_kind) on conflict do nothing;
    elsif p_kind='like' then delete from builder_feed_private.reactions where post=p_id and viewer=uid and kind='like'; end if;
  elsif p_kind='report' and aid<>uid and p_reason in ('private_info','harassment','unsafe','other') then
    insert into builder_feed_private.reports(post,reporter,reason) values(p_id,uid,p_reason) on conflict do nothing;
  elsif p_kind='block' and aid<>uid then
    insert into public.builder_blocks(blocker_id,blocked_id) values(uid,aid) on conflict do nothing;
    delete from builder_feed_private.follows where (viewer=uid and author=aid) or (viewer=aid and author=uid);
  elsif p_kind='remove' and aid=uid then
    update builder_feed_private.posts set removed=true where id=p_id and author_id=uid;
  else return false;
  end if;
  return true;
end $$;
revoke all on function public.builder_feed_upload_allowed(text),public.builder_feed_object_visible(text),
  public.builder_feed_list(boolean,integer,uuid,uuid),public.builder_feed_reserve(uuid),public.builder_feed_publish(uuid,text,text),public.builder_feed_action(text,uuid,boolean,text)
  from public,anon,authenticated;
grant execute on function public.builder_feed_upload_allowed(text),public.builder_feed_object_visible(text),
  public.builder_feed_list(boolean,integer,uuid,uuid),public.builder_feed_reserve(uuid),public.builder_feed_publish(uuid,text,text),public.builder_feed_action(text,uuid,boolean,text)
  to authenticated;

create function public.builder_feed_inspiration(p_id uuid) returns text
language sql stable security definer set search_path='' as $$
  select p.title from builder_feed_private.posts p
  where p.id=p_id and not p.removed and builder_feed_private.can_see(auth.uid(),p.author_id)
    and not exists(select 1 from builder_feed_private.reports r where r.post=p.id and r.reporter=auth.uid())
$$;
revoke all on function public.builder_feed_inspiration(uuid) from public,anon,authenticated;
grant execute on function public.builder_feed_inspiration(uuid) to authenticated;

create function public.builder_feed_me() returns boolean
language sql stable security definer set search_path='' as $$
  select builder_feed_private.eligible(auth.uid())
$$;
revoke all on function public.builder_feed_me() from public,anon,authenticated;
grant execute on function public.builder_feed_me() to authenticated;

create function public.builder_feed_comments(p_post uuid,p_focus uuid default null) returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.username,'body',c.body,'mine',c.author=auth.uid()) order by (c.id=p_focus) desc nulls last,c.created_at desc,c.id),'[]'::jsonb)
  from (
    select x.*,p.username::text from builder_feed_private.comments x
    join public.profiles p on p.id=x.author
    join builder_feed_private.posts b on b.id=x.post
    where x.post=p_post and not b.removed
    and builder_feed_private.can_see(auth.uid(),b.author_id)
    and builder_feed_private.can_see(auth.uid(),x.author)
    and not exists(select 1 from builder_feed_private.comment_reports r where r.comment=x.id and r.reporter=auth.uid())
    order by (x.id=p_focus) desc nulls last,x.created_at desc,x.id limit 30
  ) c
$$;
create function public.builder_feed_comment_action(p_action text,p_id uuid,p_text text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); aid uuid; bid uuid;
begin
  if not builder_feed_private.eligible(uid) then return false; end if;
  if p_action='add' then
    select author_id into aid from builder_feed_private.posts where id=p_id and not removed;
    if aid is null or not builder_feed_private.can_see(uid,aid) then return false; end if;
    if p_text is null or char_length(btrim(p_text)) not between 1 and 240 or p_text ~* '(https?://|www\.|@|[0-9][0-9 .+()/-]{6,}[0-9])' then return false; end if;
    perform pg_advisory_xact_lock(hashtextextended(uid::text,1));
    if (select count(*) from builder_feed_private.comments where author=uid and created_at>now()-interval '1 minute') >= 3 then return false; end if;
    insert into builder_feed_private.comments(post,author,body) values(p_id,uid,btrim(p_text));
  elsif p_action='delete' then
    delete from builder_feed_private.comments where id=p_id and author=uid;
    return found;
  elsif p_action='report' then
    select c.author,b.author_id into aid,bid from builder_feed_private.comments c join builder_feed_private.posts b on b.id=c.post where c.id=p_id and not b.removed;
    if aid is null or aid=uid or not builder_feed_private.can_see(uid,aid) or not builder_feed_private.can_see(uid,bid) then return false; end if;
    insert into builder_feed_private.comment_reports(comment,reporter) values(p_id,uid) on conflict do nothing;
  else return false; end if;
  return true;
end $$;
revoke all on function public.builder_feed_comments(uuid,uuid),public.builder_feed_comment_action(text,uuid,text) from public,anon,authenticated;
grant execute on function public.builder_feed_comments(uuid,uuid),public.builder_feed_comment_action(text,uuid,text) to authenticated;

-- Feed profile fields are opt-in; do not expose an account's private profile.
create table builder_feed_private.profile_cards (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  display_name text not null check(char_length(display_name)<=40),
  show_photo boolean not null default false
);
alter table builder_feed_private.profile_cards enable row level security;
create index builder_feed_follow_author_idx on builder_feed_private.follows(author,viewer);
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('builder-avatars','builder-avatars',false,262144,array['image/jpeg','image/png','image/webp']);

create function public.builder_feed_avatar_owns(p_name text) returns boolean
language sql stable security definer set search_path='' as $$
  select builder_feed_private.eligible(auth.uid()) and p_name=auth.uid()::text||'/avatar'
$$;
create function public.builder_feed_avatar_visible(p_name text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from builder_feed_private.profile_cards c
    where p_name=c.owner_id::text||'/avatar' and c.show_photo
    and builder_feed_private.can_see(auth.uid(),c.owner_id))
$$;
create policy builder_avatar_insert on storage.objects for insert to authenticated
with check(bucket_id='builder-avatars' and public.builder_feed_avatar_owns(name));
create policy builder_avatar_select on storage.objects for select to authenticated
using(bucket_id='builder-avatars' and (public.builder_feed_avatar_owns(name) or public.builder_feed_avatar_visible(name)));
create policy builder_avatar_update on storage.objects for update to authenticated
using(bucket_id='builder-avatars' and public.builder_feed_avatar_owns(name))
with check(bucket_id='builder-avatars' and public.builder_feed_avatar_owns(name));
create policy builder_avatar_delete on storage.objects for delete to authenticated
using(bucket_id='builder-avatars' and public.builder_feed_avatar_owns(name));

create function public.builder_feed_cards(p_users uuid[]) returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'handle',p.username::text,
    'name',coalesce(nullif(c.display_name,''),p.username::text),'photo',coalesce(c.show_photo,false))), '[]'::jsonb)
  from (select distinct id from unnest(p_users[1:12]) as t(id)) ids
  join public.profiles p on p.id=ids.id
  left join builder_feed_private.profile_cards c on c.owner_id=p.id
  where p.username is not null and builder_feed_private.can_see(auth.uid(),p.id)
$$;
create function public.builder_feed_profile_stats(p_user uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select case when builder_feed_private.can_see(auth.uid(),p_user) then jsonb_build_object(
    'followers',(select count(*) from builder_feed_private.follows f where f.author=p_user and builder_feed_private.can_see(auth.uid(),f.viewer)),
    'following',(select count(*) from builder_feed_private.follows f where f.viewer=p_user and builder_feed_private.can_see(auth.uid(),f.author)),
    'likes',(select count(*) from builder_feed_private.reactions r join builder_feed_private.posts p on r.post=p.id
      where p.author_id=p_user and not p.removed and r.kind='like')
  ) else null end
$$;
create function public.builder_feed_save_card(p_name text,p_photo boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
  if not builder_feed_private.eligible(uid) or p_name is null
    or char_length(btrim(p_name))>40 or p_name ~* '(https?://|www\.|@)' or p_photo is null then return false; end if;
  if p_photo and not exists(select 1 from storage.objects where bucket_id='builder-avatars' and name=uid::text||'/avatar')
    then return false; end if;
  insert into builder_feed_private.profile_cards values(uid,btrim(p_name),p_photo)
    on conflict(owner_id) do update set display_name=excluded.display_name,show_photo=excluded.show_photo;
  return true;
end $$;
revoke all on function public.builder_feed_avatar_owns(text),public.builder_feed_avatar_visible(text),
 public.builder_feed_cards(uuid[]),public.builder_feed_profile_stats(uuid),public.builder_feed_save_card(text,boolean)
 from public,anon,authenticated;
grant execute on function public.builder_feed_avatar_owns(text),public.builder_feed_avatar_visible(text),
 public.builder_feed_cards(uuid[]),public.builder_feed_profile_stats(uuid),public.builder_feed_save_card(text,boolean)
 to authenticated;

-- Derive private, recent activity from existing relationships; no raw event table or view identities.
create index builder_feed_view_count_idx on builder_feed_private.reactions(post) where kind='view';
create index builder_feed_recent_likes_idx on builder_feed_private.reactions(post,created_at desc) where kind='like';
create index builder_feed_recent_reposts_idx on builder_feed_private.reposts(post,created_at desc);
create index builder_feed_recent_followers_idx on builder_feed_private.follows(author,created_at desc);

create function public.builder_feed_activity() returns jsonb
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
    where c.created_at>=now()-interval '30 days'
    and not exists(select 1 from builder_feed_private.comment_reports r where r.comment=c.id and r.reporter=p.owner)
    union all
    select 'follow',null,null,null,f.viewer,f.created_at,m.id
    from me m join builder_feed_private.follows f on f.author=m.id
    where f.created_at>=now()-interval '30 days'
  ), visible as (
    select e.*,coalesce(nullif(c.display_name,''),p.username::text) name
    from events e join public.profiles p on p.id=e.actor
    left join builder_feed_private.profile_cards c on c.owner_id=e.actor
    where e.actor<>e.owner and p.username is not null and builder_feed_private.can_see(e.owner,e.actor)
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
revoke all on function public.builder_feed_activity() from public,anon,authenticated;
grant execute on function public.builder_feed_activity() to authenticated;

-- Search only the signed-in pilot's visible videos and public builder names.
create function public.builder_feed_search(p_query text) returns jsonb
language sql stable security definer set search_path='' as $$
  with q as (
    select lower(btrim(coalesce(p_query,''))) term,auth.uid() uid
    where builder_feed_private.eligible(auth.uid()) and char_length(btrim(p_query)) between 2 and 64
  ), builders as (
    select p.id,p.username::text handle,coalesce(nullif(c.display_name,''),p.username::text) name
    from q join builder_feed_private.members m on true join public.profiles p on p.id=m.user_id
    left join builder_feed_private.profile_cards c on c.owner_id=m.user_id
    where p.username is not null and builder_feed_private.can_see(q.uid,p.id)
      and ((char_length(ltrim(q.term,'@')) >= 2 and strpos(lower(p.username::text),ltrim(q.term,'@'))>0) or strpos(lower(coalesce(c.display_name,'')),q.term)>0)
    order by (lower(p.username::text)=ltrim(q.term,'@')) desc,p.username,p.id limit 12
  ), builds as (
    select p.id,p.title,p.author_id author,p.handle
    from q join builder_feed_private.posts p on not p.removed
    where strpos(lower(p.title),q.term)>0 and builder_feed_private.can_see(q.uid,p.author_id)
      and not exists(select 1 from builder_feed_private.reports r where r.post=p.id and r.reporter=q.uid)
    order by p.created_at desc,p.id desc limit 12
  )
  select jsonb_build_object('builders',coalesce((select jsonb_agg(to_jsonb(b)) from builders b),'[]'::jsonb),
    'builds',coalesce((select jsonb_agg(to_jsonb(p)) from builds p),'[]'::jsonb))
$$;
revoke all on function public.builder_feed_search(text) from public,anon,authenticated;
grant execute on function public.builder_feed_search(text) to authenticated;

-- Count-only views. Names are returned only for explicit likes, and only to the post owner.
create function public.builder_feed_engagement(p_post uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'views',(select count(*) from builder_feed_private.reactions r where r.post=b.id and r.kind='view'),
    'likes',(select count(*) from builder_feed_private.reactions r where r.post=b.id and r.kind='like'),
    'people',case when b.author_id=auth.uid() then coalesce((
      select jsonb_agg(to_jsonb(person) order by person.happened desc,person.id) from (
        select p.id,p.username::text handle,coalesce(nullif(c.display_name,''),p.username::text) name,r.created_at happened
        from builder_feed_private.reactions r join public.profiles p on p.id=r.viewer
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
revoke all on function public.builder_feed_engagement(uuid) from public,anon,authenticated;
grant execute on function public.builder_feed_engagement(uuid) to authenticated;

-- A private moderator allowlist, separate from school membership and client roles.
create table builder_feed_private.moderators (
  user_id uuid primary key references public.profiles(id) on delete cascade
);
create table builder_feed_private.report_reviews (
  post uuid primary key references builder_feed_private.posts(id) on delete cascade,
  moderator uuid references public.profiles(id) on delete set null,
  disposition text not null check(disposition in ('remove','retain')),
  reviewed_at timestamptz not null default now()
);
alter table builder_feed_private.moderators enable row level security;
alter table builder_feed_private.report_reviews enable row level security;
create index builder_feed_pending_report_idx on builder_feed_private.reports(created_at desc,post);

create function public.builder_feed_can_review() returns boolean
language sql stable security definer set search_path='' as $$
  select builder_feed_private.eligible(auth.uid())
    and exists(select 1 from builder_feed_private.moderators where user_id=auth.uid())
$$;
create function public.builder_feed_report_queue() returns jsonb
language sql stable security definer set search_path='' as $$
  select case when not public.builder_feed_can_review() then null else
    coalesce(jsonb_agg(to_jsonb(q) order by q.last_report desc,q.id),'[]'::jsonb) end
  from (
    select p.id,p.title,p.handle,p.author_id author,
      array_agg(distinct r.reason order by r.reason) reasons,count(*) reports,max(r.created_at) last_report
    from builder_feed_private.reports r join builder_feed_private.posts p on p.id=r.post
    left join builder_feed_private.report_reviews v on v.post=p.id
    where public.builder_feed_can_review() and not p.removed and (v.reviewed_at is null or r.created_at>v.reviewed_at)
    group by p.id,p.title,p.handle,p.author_id
    order by max(r.created_at) desc,p.id limit 30
  ) q
$$;
create function public.builder_feed_review_report(p_post uuid,p_disposition text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if not public.builder_feed_can_review() or p_disposition not in ('remove','retain') or p_disposition is null then return false; end if;
  perform 1 from builder_feed_private.posts where id=p_post and not removed and author_id<>auth.uid() for update;
  if not found or not exists(select 1 from builder_feed_private.reports where post=p_post) then return false; end if;
  if p_disposition='remove' then
    update builder_feed_private.posts set removed=true where id=p_post;
  end if;
  insert into builder_feed_private.report_reviews(post,moderator,disposition) values(p_post,auth.uid(),p_disposition)
  on conflict(post) do update set moderator=excluded.moderator,disposition=excluded.disposition,reviewed_at=now();
  return true;
end $$;
revoke all on function public.builder_feed_can_review(),public.builder_feed_report_queue(),public.builder_feed_review_report(uuid,text) from public,anon,authenticated;
grant execute on function public.builder_feed_can_review(),public.builder_feed_report_queue(),public.builder_feed_review_report(uuid,text) to authenticated;
