-- Reported comments can be reviewed separately without weakening membership.
alter table builder_feed_private.comments
  add column moderation_hidden boolean not null default false;

create table builder_feed_private.comment_reviews (
  comment uuid primary key references builder_feed_private.comments(id) on delete cascade,
  moderator uuid references public.profiles(id) on delete set null,
  disposition text not null check (disposition in ('remove', 'retain')),
  reviewed_at timestamptz not null default now()
);
alter table builder_feed_private.comment_reviews enable row level security;
create index builder_feed_comment_pending_idx
  on builder_feed_private.comment_reports(comment, created_at desc);

create or replace function public.builder_feed_comments(p_post uuid,p_focus uuid default null) returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.username,'body',c.body,'mine',c.author=auth.uid()) order by (c.id=p_focus) desc nulls last,c.created_at desc,c.id),'[]'::jsonb)
  from (
    select x.*,p.username::text from builder_feed_private.comments x
    join public.profiles p on p.id=x.author
    join builder_feed_private.posts b on b.id=x.post
    where x.post=p_post and not b.removed and not x.moderation_hidden
    and builder_feed_private.can_see(auth.uid(),b.author_id)
    and builder_feed_private.can_see(auth.uid(),x.author)
    and not exists(select 1 from builder_feed_private.comment_reports r where r.comment=x.id and r.reporter=auth.uid())
    order by (x.id=p_focus) desc nulls last,x.created_at desc,x.id limit 30
  ) c
$$;

create or replace function public.builder_feed_comment_action(p_action text,p_id uuid,p_text text default null)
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
    select c.author,b.author_id into aid,bid from builder_feed_private.comments c join builder_feed_private.posts b on b.id=c.post where c.id=p_id and not b.removed and not c.moderation_hidden;
    if aid is null or aid=uid or not builder_feed_private.can_see(uid,aid) or not builder_feed_private.can_see(uid,bid) then return false; end if;
    insert into builder_feed_private.comment_reports(comment,reporter) values(p_id,uid) on conflict do nothing;
  else return false; end if;
  return true;
end $$;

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

create function public.builder_feed_comment_report_queue() returns jsonb
language sql stable security definer set search_path='' as $$
  select case when not public.builder_feed_can_review() then null else
    coalesce(jsonb_agg(to_jsonb(q) order by q.last_report desc,q.id),'[]'::jsonb) end
  from (
    select c.id,c.post,b.author_id as post_author,b.title,c.body,count(*) as reports,
      max(r.created_at) as last_report
    from builder_feed_private.comment_reports r
    join builder_feed_private.comments c on c.id=r.comment
    join builder_feed_private.posts b on b.id=c.post
    left join builder_feed_private.comment_reviews v on v.comment=c.id
    where public.builder_feed_can_review() and not c.moderation_hidden and not b.removed
      and c.author<>auth.uid() and (v.reviewed_at is null or r.created_at>v.reviewed_at)
    group by c.id,b.id
    order by max(r.created_at) desc,c.id limit 30
  ) q
$$;

create function public.builder_feed_review_comment(p_comment uuid,p_disposition text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if not public.builder_feed_can_review() or p_disposition is null or p_disposition not in ('remove','retain') then
    return false;
  end if;
  perform 1 from builder_feed_private.comments c
  join builder_feed_private.posts b on b.id=c.post
  where c.id=p_comment and not c.moderation_hidden and not b.removed and c.author<>auth.uid()
  for update of c;
  if not found or not exists(
    select 1 from builder_feed_private.comment_reports r where r.comment=p_comment
  ) then return false; end if;
  if p_disposition='remove' then
    update builder_feed_private.comments set moderation_hidden=true where id=p_comment;
  end if;
  insert into builder_feed_private.comment_reviews(comment,moderator,disposition)
  values(p_comment,auth.uid(),p_disposition)
  on conflict(comment) do update
  set moderator=excluded.moderator,disposition=excluded.disposition,reviewed_at=now();
  return true;
end $$;

revoke all on function public.builder_feed_comment_report_queue(),public.builder_feed_review_comment(uuid,text)
  from public,anon,authenticated;
grant execute on function public.builder_feed_comment_report_queue(),public.builder_feed_review_comment(uuid,text)
  to authenticated;
