-- Recognition of a real build is intentionally independent of participation,
-- student privacy, guardian decisions, and any role or feed permission.
create table builder_feed_private.adult_build_checks (
  builder uuid primary key references public.profiles(id) on delete cascade,
  post uuid not null references builder_feed_private.posts(id) on delete cascade,
  submitted_at timestamptz not null default now(),
  state text not null default 'pending' check (state in ('pending','approved','declined','withdrawn')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz
);
alter table builder_feed_private.adult_build_checks enable row level security;
revoke all on builder_feed_private.adult_build_checks from public,anon,authenticated,service_role;

create function public.builder_feed_adult_build_check(p_builder uuid)
returns text language sql stable security definer set search_path='' as $$
  select case
    when not builder_feed_private.eligible(auth.uid()) then null
    when not builder_feed_private.eligible(p_builder) then null
    when auth.uid()=p_builder then coalesce((select case
      when p.removed then 'ready' else c.state end
      from builder_feed_private.adult_build_checks c
      join builder_feed_private.posts p on p.id=c.post and p.author_id=c.builder
      where c.builder=p_builder),'ready')
    when builder_feed_private.can_see(auth.uid(),p_builder) and exists(
      select 1 from builder_feed_private.adult_build_checks c
      join builder_feed_private.posts p on p.id=c.post and p.author_id=c.builder
      where c.builder=p_builder and c.state='approved' and not p.removed
        and not exists(select 1 from builder_feed_private.reports r
          where r.post=p.id and r.reporter=auth.uid()))
      then 'approved'
    else null end
$$;

create function public.builder_feed_adult_build_check_submit(p_post uuid, p_withdraw boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
  if not builder_feed_private.eligible(actor) or p_withdraw is null then return false; end if;
  if p_withdraw then
    update builder_feed_private.adult_build_checks set state='withdrawn'
      where builder=actor and state in ('pending','approved');
    return found;
  end if;
  if not exists(select 1 from builder_feed_private.posts p
    where p.id=p_post and p.author_id=actor and not p.removed) then return false; end if;
  insert into builder_feed_private.adult_build_checks(builder,post) values(actor,p_post)
  on conflict(builder) do update set post=excluded.post,state='pending',submitted_at=now(),
    reviewed_by=null,reviewed_at=null
    where adult_build_checks.state not in ('pending','approved')
       or not exists(select 1 from builder_feed_private.posts p
         where p.id=adult_build_checks.post and not p.removed);
  return found;
end $$;

create function public.builder_feed_adult_build_check_queue(p_approved boolean,p_offset integer)
returns jsonb language sql stable security definer set search_path='' as $$
  select case when not builder_feed_private.student_gallery_operator_allowed(auth.uid())
    or not builder_feed_private.eligible(auth.uid()) then null
    else coalesce((select jsonb_agg(to_jsonb(row_data)) from (
      select c.builder,c.post,p.title,p.handle from builder_feed_private.adult_build_checks c
      join builder_feed_private.posts p on p.id=c.post and p.author_id=c.builder
      where c.builder<>auth.uid() and not p.removed
        and builder_feed_private.can_see(auth.uid(),c.builder)
        and not exists(select 1 from builder_feed_private.reports r where r.post=p.id and r.reporter=auth.uid())
        and c.state=case when p_approved then 'approved' else 'pending' end
      order by c.submitted_at,c.builder limit 21 offset greatest(0,least(coalesce(p_offset,0),980))
    ) row_data),'[]'::jsonb) end
$$;

create function public.builder_feed_adult_build_check_decide(p_builder uuid,p_post uuid,p_choice text,p_checked boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
  if actor=p_builder or p_choice is null or p_choice not in ('approve','decline','revoke')
    or (p_choice='approve' and p_checked is not true)
    or not builder_feed_private.student_gallery_operator_allowed(actor)
    or not builder_feed_private.eligible(actor) then return false; end if;
  update builder_feed_private.adult_build_checks c
    set state=case p_choice when 'approve' then 'approved' when 'decline' then 'declined' else 'withdrawn' end,
        reviewed_by=actor,reviewed_at=now()
    where c.builder=p_builder and c.post=p_post
      and c.state=case when p_choice='revoke' then 'approved' else 'pending' end
      and (p_choice<>'approve' or (
        builder_feed_private.can_see(actor,c.builder)
        and exists(select 1 from builder_feed_private.posts p
          where p.id=c.post and p.author_id=c.builder and not p.removed)
        and not exists(select 1 from builder_feed_private.reports r where r.post=c.post and r.reporter=actor)));
  return found;
end $$;

revoke all on function public.builder_feed_adult_build_check(uuid),
 public.builder_feed_adult_build_check_submit(uuid,boolean),
 public.builder_feed_adult_build_check_queue(boolean,integer),
 public.builder_feed_adult_build_check_decide(uuid,uuid,text,boolean)
 from public,anon,authenticated,service_role;
grant execute on function public.builder_feed_adult_build_check(uuid),
 public.builder_feed_adult_build_check_submit(uuid,boolean),
 public.builder_feed_adult_build_check_queue(boolean,integer),
 public.builder_feed_adult_build_check_decide(uuid,uuid,text,boolean) to authenticated;
