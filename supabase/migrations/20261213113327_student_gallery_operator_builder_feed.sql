-- Dedicated Student Work operators. Never copy adult feed or report roles here.
alter table builder_feed_private.student_project_settings
  add column participant_intake_open boolean not null default false;
create table builder_feed_private.student_gallery_operators (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  expires_at timestamptz not null,
  revoked_at timestamptz
);
alter table builder_feed_private.student_gallery_permissions
  add column decision text check(decision in ('approved','declined','revoked'));
create table builder_feed_private.student_gallery_participant_requests (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  notice_version text not null check(notice_version='student-feed-adult-participant-v2'),
  requested_at timestamptz not null default now(),
  decision text check(decision in ('approved','declined','revoked')),
  withdrawn_at timestamptz
);
create table builder_feed_private.student_gallery_reviews (
  receipt uuid primary key,
  operator_id uuid references public.profiles(id) on delete set null,
  guardian_link uuid references public.guardian_authorization_requests(id) on delete cascade,
  participant_id uuid references builder_feed_private.student_gallery_participant_requests(user_id) on delete cascade,
  decision text not null check(decision in ('approved','declined','revoked')),
  expires_at timestamptz,
  decided_at timestamptz not null default now(),
  check ((guardian_link is null) <> (participant_id is null)),
  check ((decision='approved')=(expires_at is not null))
);
alter table builder_feed_private.student_gallery_operators enable row level security;
alter table builder_feed_private.student_gallery_participant_requests enable row level security;
alter table builder_feed_private.student_gallery_reviews enable row level security;
revoke all on builder_feed_private.student_gallery_operators,builder_feed_private.student_gallery_participant_requests,
  builder_feed_private.student_gallery_reviews from public,anon,authenticated,service_role;

create function builder_feed_private.student_gallery_adult_active(p_user uuid)
returns boolean language sql stable set search_path='' as $$
  select exists(
    select 1 from public.profiles p join auth.users u on u.id=p.id
    where p.id=p_user and not p.is_minor and p.age_band in ('18_24','25_plus')
      and p.account_status='active' and p.deleted_at is null and not p.safeguarding_review_required
      and u.deleted_at is null and u.email_confirmed_at is not null and coalesce(u.banned_until<=now(),true)
      and exists(select 1 from public.onboarding_checkpoints o where o.user_id=p.id and o.status='completed'))
$$;
create function builder_feed_private.student_gallery_operator_allowed(p_user uuid)
returns boolean language sql stable set search_path='' as $$
  select builder_feed_private.student_gallery_adult_active(p_user) and exists(
    select 1 from builder_feed_private.student_gallery_operators r
    where r.user_id=p_user and r.expires_at>now() and r.revoked_at is null)
$$;
revoke all on function builder_feed_private.student_gallery_adult_active(uuid),
  builder_feed_private.student_gallery_operator_allowed(uuid) from public,anon,authenticated,service_role;

-- Only verified, currently opted-in records count; receipts are not bearer credentials.
create or replace function builder_feed_private.student_gallery_authorized_since(p_student uuid)
returns timestamptz language sql stable set search_path='' as $$
  select max(v.verified_at) from builder_feed_private.student_gallery_permissions v
  join public.guardian_authorization_requests g on g.id=v.guardian_link
  join builder_feed_private.student_gallery_reviews r on r.receipt=v.review_receipt and r.guardian_link=g.id
  where p_student is not null
    and v.guardian_link in (select builder_feed_private.student_project_live_links(null,p_student))
    and v.decision='approved' and r.decision='approved' and v.withdrawn_at is null
    and v.verified_at>=g.granted_at and v.verified_at<=now() and v.expires_at>now() and r.expires_at>now()
$$;
create or replace function builder_feed_private.student_gallery_participant_allowed(p_adult uuid)
returns boolean language sql stable set search_path='' as $$
  select builder_feed_private.student_gallery_adult_active(p_adult) and exists(
    select 1 from builder_feed_private.student_gallery_participants e
    join builder_feed_private.student_gallery_participant_requests q on q.user_id=e.user_id
    join builder_feed_private.student_gallery_reviews r on r.receipt=e.review_receipt and r.participant_id=e.user_id
    where e.user_id=p_adult and e.verified_at>=q.requested_at and e.verified_at<=now()
      and e.expires_at>now() and e.revoked_at is null and q.withdrawn_at is null
      and q.decision='approved' and r.decision='approved' and r.expires_at>now()
  )
$$;

create or replace function public.builder_feed_student_gallery_guardian_state()
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('open',exists(select 1 from builder_feed_private.student_project_settings where gallery_intake_open),
    'requests',coalesce(jsonb_agg(jsonb_build_object('link',v.guardian_link,'state',
      case when v.withdrawn_at is not null then 'withdrawn' when v.decision='revoked' then 'revoked'
           when v.decision='declined' then 'declined' when v.expires_at<=now() then 'expired'
           when v.decision='approved' then 'approved' else 'pending' end)), '[]'::jsonb))
  from builder_feed_private.student_gallery_permissions v where auth.uid() is not null
    and v.guardian_link in (select builder_feed_private.student_project_live_links(auth.uid(),null))
$$;
create or replace function public.builder_feed_student_gallery_guardian_request(p_link uuid,p_action text,p_notice text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
  if uid is null or p_action is null or p_action not in ('request','withdraw') then return false; end if;
  perform 1 from public.guardian_authorization_requests where id=p_link and guardian_user_id=uid for update;
  if not found then return false; end if;
  if p_action='withdraw' then
    update builder_feed_private.student_gallery_permissions set withdrawn_at=now()
      where guardian_link=p_link and withdrawn_at is null and (decision is null or decision='approved');
    return found;
  end if;
  if p_notice is distinct from 'student-feed-participants-handle-v2'
    or not exists(select 1 from builder_feed_private.student_project_settings where gallery_intake_open)
    or not exists(select 1 from builder_feed_private.student_project_live_links(uid,null) x where x=p_link)
  then return false; end if;
  insert into builder_feed_private.student_gallery_permissions(guardian_link,notice_version) values(p_link,p_notice)
  on conflict(guardian_link) do update set requested_at=now(),withdrawn_at=null,verified_at=null,
    expires_at=null,review_receipt=null,decision=null
    where student_gallery_permissions.withdrawn_at is not null or student_gallery_permissions.expires_at<=now()
      or student_gallery_permissions.decision in ('declined','revoked');
  return true;
end $$;

create function public.builder_feed_student_gallery_participant_state()
returns jsonb language sql stable security definer set search_path='' as $$
  select case when builder_feed_private.student_gallery_adult_active(auth.uid()) then jsonb_build_object(
    'open',exists(select 1 from builder_feed_private.student_project_settings where participant_intake_open),
    'status',coalesce((
      select case when q.withdrawn_at is not null then 'withdrawn' when q.decision='revoked' then 'revoked'
        when q.decision='declined' then 'declined' when e.expires_at<=now() then 'expired'
        when builder_feed_private.student_gallery_participant_allowed(q.user_id) then 'approved' else 'pending' end
      from builder_feed_private.student_gallery_participant_requests q
      left join builder_feed_private.student_gallery_participants e on e.user_id=q.user_id
      where q.user_id=auth.uid()),'not_requested')) else null end
$$;
create function public.builder_feed_student_gallery_participant_request(p_action text,p_notice text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
  if uid is null or p_action is null or p_action not in ('request','withdraw') then return false; end if;
  perform 1 from public.profiles p where p.id=uid for update;
  if not found then return false; end if;
  if p_action='withdraw' then
    update builder_feed_private.student_gallery_participant_requests set withdrawn_at=now()
      where user_id=uid and withdrawn_at is null and (decision is null or decision='approved');
    if not found then return false; end if;
    update builder_feed_private.student_gallery_participants set revoked_at=now()
      where user_id=uid and revoked_at is null;
    return true;
  end if;
  if not builder_feed_private.student_gallery_adult_active(uid)
    or p_notice is distinct from 'student-feed-adult-participant-v2'
    or not exists(select 1 from builder_feed_private.student_project_settings where participant_intake_open)
  then return false; end if;
  insert into builder_feed_private.student_gallery_participant_requests(user_id,notice_version) values(uid,p_notice)
  on conflict(user_id) do update set requested_at=now(),withdrawn_at=null,decision=null
    where student_gallery_participant_requests.withdrawn_at is not null
      or student_gallery_participant_requests.decision in ('declined','revoked')
      or exists(select 1 from builder_feed_private.student_gallery_participants e where e.user_id=uid and e.expires_at<=now());
  return true;
end $$;

-- Only an assigned, active operator can see bounded operational handles.
create function public.builder_feed_student_gallery_operator_queue(p_state text default 'pending',p_offset integer default 0)
returns jsonb language sql stable security definer set search_path='' as $$
  select case when not builder_feed_private.student_gallery_operator_allowed(auth.uid()) then null else coalesce((
    select jsonb_agg(jsonb_build_object('id',q.id,'kind',q.kind,'requester',q.requester,
      'student',q.student,'state',q.state,'expires',q.expires) order by (q.state='pending') desc,q.requested,q.id)
    from (
      select * from (
        select v.guardian_link id,'guardian'::text kind,a.username::text requester,s.username::text student,
          coalesce(v.decision,'pending') state,v.requested_at requested,v.expires_at expires
        from builder_feed_private.student_gallery_permissions v
        join public.guardian_authorization_requests g on g.id=v.guardian_link
        join public.profiles a on a.id=g.guardian_user_id
        join public.profiles s on s.id=g.minor_user_id
        where v.withdrawn_at is null and ((p_state='pending' and v.decision is null)
          or (p_state='approved' and v.decision='approved' and v.expires_at>now()))
          and g.guardian_user_id<>auth.uid() and g.minor_user_id<>auth.uid()
          and g.id in (select builder_feed_private.student_project_live_links(g.guardian_user_id,null))
        union all
        select q.user_id,'participant'::text,a.username::text,null::text,coalesce(q.decision,'pending'),q.requested_at,e.expires_at
        from builder_feed_private.student_gallery_participant_requests q
        join public.profiles a on a.id=q.user_id
        left join builder_feed_private.student_gallery_participants e on e.user_id=q.user_id
        where q.withdrawn_at is null and ((p_state='pending' and q.decision is null)
          or (p_state='approved' and q.decision='approved' and e.expires_at>now()))
          and q.user_id<>auth.uid() and builder_feed_private.student_gallery_adult_active(q.user_id)
      ) candidates order by (state='pending') desc,requested,id
        limit 21 offset greatest(0,least(coalesce(p_offset,0),980))
    ) q
  ),'[]'::jsonb) end
$$;

create function public.builder_feed_student_gallery_operator_decide(
  p_kind text,p_request uuid,p_choice text,p_days integer default null,p_verified boolean default false
) returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); outcome text; receipt uuid:=gen_random_uuid(); until_time timestamptz;
  guardian public.guardian_authorization_requests%rowtype;
  grant_row builder_feed_private.student_gallery_permissions%rowtype;
  participant builder_feed_private.student_gallery_participant_requests%rowtype;
begin
  if not builder_feed_private.student_gallery_operator_allowed(uid) or p_kind is null or p_choice is null
     or p_kind not in ('guardian','participant') or p_choice not in ('approve','decline','revoke')
  then return false; end if;
  if p_choice='approve' then
    if p_verified is not true or p_days is null or p_days not in (30,90,180,365) then return false; end if;
    outcome:='approved'; until_time:=now()+make_interval(days=>p_days);
  elsif p_choice='decline' then outcome:='declined';
  else outcome:='revoked'; end if;

  if p_kind='guardian' then
    select * into guardian from public.guardian_authorization_requests where id=p_request for update;
    if not found or guardian.guardian_user_id=uid or guardian.minor_user_id=uid then return false; end if;
    select * into grant_row from builder_feed_private.student_gallery_permissions where guardian_link=p_request for update;
    if not found or grant_row.withdrawn_at is not null then return false; end if;
    if p_choice='revoke' then
      if grant_row.decision is distinct from 'approved' then return false; end if;
    elsif grant_row.decision is not null or not exists(select 1 from builder_feed_private.student_project_live_links(guardian.guardian_user_id,null) x where x=p_request)
    then return false; end if;
    update builder_feed_private.student_gallery_permissions set decision=outcome,
      verified_at=case when p_choice='approve' then now() else verified_at end,
      expires_at=case when p_choice='approve' then until_time else expires_at end,
      review_receipt=case when p_choice='approve' then receipt else review_receipt end
      where guardian_link=p_request;
    insert into builder_feed_private.student_gallery_reviews(receipt,operator_id,guardian_link,decision,expires_at)
      values(receipt,uid,p_request,outcome,until_time);
  else
    if p_request=uid then return false; end if;
    perform 1 from public.profiles where id=p_request for update;
    if not found then return false; end if;
    select * into participant from builder_feed_private.student_gallery_participant_requests where user_id=p_request for update;
    if not found or participant.withdrawn_at is not null then return false; end if;
    if p_choice='revoke' then
      if participant.decision is distinct from 'approved' then return false; end if;
      update builder_feed_private.student_gallery_participants set revoked_at=now() where user_id=p_request;
    elsif participant.decision is not null or not builder_feed_private.student_gallery_adult_active(p_request) then return false;
    elsif p_choice='approve' then
      insert into builder_feed_private.student_gallery_participants(user_id,verified_at,expires_at,review_receipt)
        values(p_request,now(),until_time,receipt)
        on conflict(user_id) do update set verified_at=excluded.verified_at,expires_at=excluded.expires_at,
          review_receipt=excluded.review_receipt,revoked_at=null;
    end if;
    update builder_feed_private.student_gallery_participant_requests set decision=outcome where user_id=p_request;
    insert into builder_feed_private.student_gallery_reviews(receipt,operator_id,participant_id,decision,expires_at)
      values(receipt,uid,p_request,outcome,until_time);
  end if;
  return true;
end $$;

create function public.builder_feed_student_gallery_can_operate()
returns boolean language sql stable security definer set search_path='' as $$
  select builder_feed_private.student_gallery_operator_allowed(auth.uid())
$$;

revoke all on function public.builder_feed_student_gallery_participant_state(),
 public.builder_feed_student_gallery_participant_request(text,text),public.builder_feed_student_gallery_operator_queue(text,integer),
 public.builder_feed_student_gallery_operator_decide(text,uuid,text,integer,boolean),public.builder_feed_student_gallery_can_operate()
 from public,anon,authenticated,service_role;
grant execute on function public.builder_feed_student_gallery_participant_state(),
 public.builder_feed_student_gallery_participant_request(text,text),public.builder_feed_student_gallery_operator_queue(text,integer),
 public.builder_feed_student_gallery_operator_decide(text,uuid,text,integer,boolean),public.builder_feed_student_gallery_can_operate()
 to authenticated;
