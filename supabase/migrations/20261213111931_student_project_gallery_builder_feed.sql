-- One opt-in gallery, not a directory, school silo, or per-clip invitation.
alter table builder_feed_private.student_project_settings
  add column gallery_intake_open boolean not null default false,
  add column gallery_open boolean not null default false;
create table builder_feed_private.student_gallery_permissions (
  guardian_link uuid primary key references public.guardian_authorization_requests(id) on delete cascade,
  notice_version text not null check(notice_version='student-feed-participants-handle-v2'),
  requested_at timestamptz not null default now(),
  verified_at timestamptz,
  expires_at timestamptz,
  review_receipt uuid,
  withdrawn_at timestamptz,
  check ((verified_at is null and expires_at is null and review_receipt is null)
     or (verified_at is not null and expires_at is not null and review_receipt is not null
         and verified_at>=requested_at and expires_at>verified_at))
);
create table builder_feed_private.student_gallery_participants (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  verified_at timestamptz not null,
  expires_at timestamptz not null check(expires_at>verified_at),
  review_receipt uuid not null,
  revoked_at timestamptz
);
create table builder_feed_private.student_gallery_posts (
  draft uuid primary key references builder_feed_private.student_project_drafts(id) on delete cascade,
  shared_at timestamptz not null default now(),
  search_handle text check(search_handle ~ '^[a-z][a-z0-9_]{2,29}$')
);
create index student_gallery_posts_handle_idx on builder_feed_private.student_gallery_posts(search_handle,shared_at desc) where search_handle is not null;
create index student_gallery_posts_date_idx on builder_feed_private.student_gallery_posts(shared_at desc,draft);
create table builder_feed_private.student_gallery_reports (
  id uuid primary key default gen_random_uuid(),
  draft uuid not null references builder_feed_private.student_project_drafts(id) on delete cascade,
  reporter uuid not null references public.profiles(id) on delete cascade,
  reason text not null check(reason in ('private_info','unsafe','other')),
  reported_at timestamptz not null default now(),
  reviewed_at timestamptz,
  disposition text check(disposition in ('hide','dismiss')),
  reviewer uuid references public.profiles(id) on delete set null
);
create unique index student_gallery_one_pending_idx on builder_feed_private.student_gallery_reports(draft) where reviewed_at is null;
create index student_gallery_reports_clip_time_idx on builder_feed_private.student_gallery_reports(draft,reported_at desc);
alter table builder_feed_private.student_gallery_permissions enable row level security;
alter table builder_feed_private.student_gallery_participants enable row level security;
alter table builder_feed_private.student_gallery_posts enable row level security;
alter table builder_feed_private.student_gallery_reports enable row level security;
revoke all on builder_feed_private.student_gallery_permissions,builder_feed_private.student_gallery_participants,
  builder_feed_private.student_gallery_posts,builder_feed_private.student_gallery_reports
  from public,anon,authenticated,service_role;

create function builder_feed_private.student_gallery_authorized_since(p_student uuid)
returns timestamptz language sql stable set search_path='' as $$
  select max(v.verified_at) from builder_feed_private.student_gallery_permissions v
  join public.guardian_authorization_requests g on g.id=v.guardian_link
  where p_student is not null
    and v.guardian_link in (select builder_feed_private.student_project_live_links(null,p_student))
    and v.withdrawn_at is null and v.verified_at>=g.granted_at
    and v.verified_at<=now() and v.expires_at>now() and v.review_receipt is not null
$$;
create function builder_feed_private.student_gallery_participant_allowed(p_adult uuid)
returns boolean language sql stable set search_path='' as $$
  select exists(
    select 1 from builder_feed_private.student_gallery_participants e
    join public.profiles p on p.id=e.user_id
    join auth.users u on u.id=p.id
    where e.user_id=p_adult and e.verified_at<=now() and e.expires_at>now() and e.revoked_at is null
      and not p.is_minor and p.age_band in ('18_24','25_plus') and p.account_status='active'
      and p.deleted_at is null and not p.safeguarding_review_required and u.deleted_at is null
      and u.email_confirmed_at is not null and coalesce(u.banned_until<=now(),true)
      and exists(select 1 from public.onboarding_checkpoints o where o.user_id=p.id and o.status='completed')
  )
$$;
create function builder_feed_private.student_gallery_may_view(p_viewer uuid)
returns boolean language sql stable set search_path='' as $$
  select p_viewer is not null
    and exists(select 1 from builder_feed_private.student_project_settings where singleton and gallery_open)
    and (builder_feed_private.student_gallery_authorized_since(p_viewer) is not null
       or builder_feed_private.student_gallery_participant_allowed(p_viewer))
$$;
create function builder_feed_private.student_gallery_held(p_draft uuid)
returns boolean language sql stable set search_path='' as $$
  select exists(select 1 from builder_feed_private.student_gallery_reports
    where draft=p_draft and (reviewed_at is null or disposition='hide'))
$$;
create function builder_feed_private.student_gallery_can_watch(p_draft uuid,p_viewer uuid)
returns boolean language sql stable set search_path='' as $$
  select builder_feed_private.student_gallery_may_view(p_viewer) and exists(
    select 1 from builder_feed_private.student_gallery_posts s
    join builder_feed_private.student_project_drafts d on d.id=s.draft
    join builder_feed_private.student_clip_reservations m on m.draft_id=d.id and m.owner_id=d.owner_id
    where s.draft=p_draft and m.removal_started_at is null
      and s.shared_at>=builder_feed_private.student_gallery_authorized_since(d.owner_id)
      and builder_feed_private.student_clip_allowed(d.owner_id)
      and not builder_feed_private.student_gallery_held(d.id)
      and not exists(select 1 from public.builder_blocks b
        where (b.blocker_id=p_viewer and b.blocked_id=d.owner_id)
           or (b.blocker_id=d.owner_id and b.blocked_id=p_viewer))
      and exists(select 1 from storage.objects o
        where o.bucket_id='student-project-clips' and o.name=m.owner_id::text||'/'||m.draft_id::text)
  )
$$;
revoke all on function builder_feed_private.student_gallery_authorized_since(uuid),
  builder_feed_private.student_gallery_participant_allowed(uuid),builder_feed_private.student_gallery_may_view(uuid),
  builder_feed_private.student_gallery_held(uuid),builder_feed_private.student_gallery_can_watch(uuid,uuid)
  from public,anon,authenticated,service_role;

-- Verified permission for this clearly stated purpose can open private drafts
-- and clips too, so a guardian does not need to approve three separate steps.
create or replace function builder_feed_private.student_project_drafts_allowed(p_student uuid)
returns boolean language sql stable set search_path='' as $$
  select p_student is not null
    and exists(select 1 from builder_feed_private.student_project_settings where singleton and drafts_open)
    and (builder_feed_private.student_gallery_authorized_since(p_student) is not null or exists(
      select 1 from builder_feed_private.student_project_permissions v
      join public.guardian_authorization_requests g on g.id=v.guardian_link
      where v.guardian_link in (select builder_feed_private.student_project_live_links(null,p_student))
        and v.notice_version='student-private-drafts-v1' and v.withdrawn_at is null
        and v.verified_at>=g.granted_at and v.verified_at<=now() and v.expires_at>now()
        and v.review_receipt is not null
    ))
$$;
create or replace function builder_feed_private.student_clip_allowed(p_user uuid)
returns boolean language sql stable set search_path='' as $$
  select builder_feed_private.student_project_drafts_allowed(p_user)
    and exists(select 1 from builder_feed_private.student_project_settings where singleton and clips_open)
    and (builder_feed_private.student_gallery_authorized_since(p_user) is not null or exists(
      select 1 from builder_feed_private.student_clip_permissions c
      join builder_feed_private.student_project_permissions p using(guardian_link)
      where c.guardian_link in (select builder_feed_private.student_project_live_links(null,p_user))
        and p.withdrawn_at is null and p.review_receipt is not null and p.verified_at<=now() and p.expires_at>now()
        and c.verified_at>=p.verified_at and c.verified_at<=now() and c.expires_at>now() and c.revoked_at is null
    ))
$$;
create function public.builder_feed_student_gallery_guardian_state()
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('open',exists(select 1 from builder_feed_private.student_project_settings where gallery_intake_open),
    'requests',coalesce(jsonb_agg(jsonb_build_object('link',v.guardian_link,'state',
      case when v.withdrawn_at is not null then 'withdrawn' when v.expires_at<=now() then 'expired'
           when v.verified_at<=now() then 'approved' else 'pending' end)), '[]'::jsonb))
  from builder_feed_private.student_gallery_permissions v where auth.uid() is not null
    and v.guardian_link in (select builder_feed_private.student_project_live_links(auth.uid(),null))
$$;
create function public.builder_feed_student_gallery_guardian_request(p_link uuid,p_action text,p_notice text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
  if uid is null or p_action is null or p_action not in ('request','withdraw') then return false; end if;
  perform 1 from public.guardian_authorization_requests where id=p_link and guardian_user_id=uid for update;
  if not found then return false; end if;
  if p_action='withdraw' then
    update builder_feed_private.student_gallery_permissions set withdrawn_at=now()
      where guardian_link=p_link and withdrawn_at is null;
    return found;
  end if;
  if p_notice is distinct from 'student-feed-participants-handle-v2'
    or not exists(select 1 from builder_feed_private.student_project_settings where gallery_intake_open)
    or not exists(select 1 from builder_feed_private.student_project_live_links(uid,null) x where x=p_link)
  then return false; end if;
  insert into builder_feed_private.student_gallery_permissions(guardian_link,notice_version) values(p_link,p_notice)
  on conflict(guardian_link) do update set requested_at=now(),withdrawn_at=null,verified_at=null,expires_at=null,review_receipt=null
    where student_gallery_permissions.withdrawn_at is not null or student_gallery_permissions.expires_at<=now();
  return true;
end $$;

create function public.builder_feed_student_gallery_can_view()
returns boolean language sql stable security definer set search_path='' as $$
  select builder_feed_private.student_gallery_may_view(auth.uid())
$$;
create function public.builder_feed_student_gallery_list(p_offset integer default 0)
returns jsonb language sql stable security definer set search_path='' as $$
  select case when not builder_feed_private.student_gallery_may_view(auth.uid()) then null else coalesce((
    select jsonb_agg(g.draft order by g.shared_at desc,g.draft)
    from (select s.draft,s.shared_at from builder_feed_private.student_gallery_posts s
      where builder_feed_private.student_gallery_can_watch(s.draft,auth.uid())
      order by s.shared_at desc,s.draft limit 9 offset greatest(0,least(coalesce(p_offset,0),960))) g
  ),'[]'::jsonb) end
$$;
create function public.builder_feed_student_gallery_share(p_draft uuid,p_enabled boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
  if uid is null or p_enabled is null then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text,821037));
  if not exists(select 1 from builder_feed_private.student_project_drafts where id=p_draft and owner_id=uid)
  then return false; end if;
  if not p_enabled then
    delete from builder_feed_private.student_gallery_posts where draft=p_draft;
    return true;
  end if;
  if not builder_feed_private.student_gallery_may_view(uid)
    or builder_feed_private.student_gallery_authorized_since(uid) is null
    or public.builder_feed_student_clip_preview(p_draft) is null
  then return false; end if;
  insert into builder_feed_private.student_gallery_posts(draft,search_handle)
    values(p_draft,(select lower(username::text) from public.profiles where id=uid))
    on conflict(draft) do update set shared_at=now(),search_handle=excluded.search_handle;
  return true;
end $$;
create function public.builder_feed_student_gallery_report(p_draft uuid,p_reason text)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
  if uid is null or p_reason is null or p_reason not in ('private_info','unsafe','other')
    or not builder_feed_private.student_gallery_can_watch(p_draft,uid)
    or exists(select 1 from builder_feed_private.student_project_drafts where id=p_draft and owner_id=uid)
  then return false; end if;
  insert into builder_feed_private.student_gallery_reports(draft,reporter,reason) values(p_draft,uid,p_reason)
    on conflict(draft) where reviewed_at is null do nothing;
  return found;
end $$;
create function builder_feed_private.student_gallery_can_review()
returns boolean language sql stable set search_path='' as $$
  select public.builder_feed_can_review() and builder_feed_private.student_gallery_participant_allowed(auth.uid())
$$;
revoke all on function builder_feed_private.student_gallery_can_review() from public,anon,authenticated,service_role;
create function public.builder_feed_student_gallery_report_queue()
returns jsonb language sql stable security definer set search_path='' as $$
  select case when not builder_feed_private.student_gallery_can_review() then null else coalesce((
    select jsonb_agg(jsonb_build_object('id',r.id,'draft',r.draft,'reason',r.reason) order by r.reported_at,r.id)
    from (select id,draft,reason,reported_at from builder_feed_private.student_gallery_reports
      where reviewed_at is null order by reported_at,id limit 30) r
  ),'[]'::jsonb) end
$$;
create function public.builder_feed_student_gallery_review(p_report uuid,p_decision text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if not builder_feed_private.student_gallery_can_review() or p_decision is null or p_decision not in ('hide','dismiss')
  then return false; end if;
  update builder_feed_private.student_gallery_reports set reviewed_at=now(),reviewer=auth.uid(),disposition=p_decision
    where id=p_report and reviewed_at is null;
  return found;
end $$;

create or replace function public.builder_feed_student_clip_preview(p_draft uuid)
returns text language sql stable security definer set search_path='' as $$
  select m.owner_id::text||'/'||m.draft_id::text from builder_feed_private.student_clip_reservations m
  where m.draft_id=p_draft and m.owner_id=auth.uid() and m.removal_started_at is null
    and builder_feed_private.student_clip_allowed(auth.uid())
    and not builder_feed_private.student_gallery_held(m.draft_id)
    and exists(select 1 from storage.objects o
      where o.bucket_id='student-project-clips' and o.name=m.owner_id::text||'/'||m.draft_id::text)
$$;
create function public.builder_feed_student_clip_access(p_draft uuid,p_moderation boolean default false)
returns boolean language sql stable security definer set search_path='' as $$
  select case when p_moderation is true then exists (
    select 1 from builder_feed_private.student_clip_reservations m
    where m.draft_id=p_draft and m.removal_started_at is null
      and builder_feed_private.student_gallery_can_review()
      and builder_feed_private.student_gallery_authorized_since(m.owner_id) is not null
      and exists(select 1 from builder_feed_private.student_gallery_reports r where r.draft=p_draft and r.reviewed_at is null)
  ) else public.builder_feed_student_clip_preview(p_draft) is not null
      or builder_feed_private.student_gallery_can_watch(p_draft,auth.uid()) end
$$;
create function public.builder_feed_student_clip_service_path(p_draft uuid)
returns text language sql stable security definer set search_path='' as $$
  select m.owner_id::text||'/'||m.draft_id::text from builder_feed_private.student_clip_reservations m
  where m.draft_id=p_draft and m.removal_started_at is null
$$;
revoke all on function public.builder_feed_student_clip_service_path(uuid) from public,anon,authenticated,service_role;
grant execute on function public.builder_feed_student_clip_service_path(uuid) to service_role;

create or replace function public.builder_feed_student_clip_begin_remove(p_draft uuid)
returns text[] language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); paths text[];
begin
  if uid is null then return '{}'::text[]; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text,821037));
  delete from builder_feed_private.student_gallery_posts s using builder_feed_private.student_project_drafts d
    where s.draft=d.id and d.owner_id=uid and (p_draft is null or d.id=p_draft);
  with closed as (
    update builder_feed_private.student_clip_reservations set removal_started_at=coalesce(removal_started_at,now())
      where owner_id=uid and (p_draft is null or draft_id=p_draft) returning draft_id
  )
  select coalesce(array_agg(uid::text||'/'||draft_id::text),'{}'::text[]) into paths from closed;
  return paths;
end $$;

create or replace function public.builder_feed_student_mine(p_include_drafts boolean default true)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('allowed',state.allowed,
    'clips_allowed',case when p_include_drafts then builder_feed_private.student_clip_allowed(auth.uid()) else false end,
    'gallery_allowed',builder_feed_private.student_gallery_may_view(auth.uid()),
    'has_saved',exists(select 1 from builder_feed_private.student_project_drafts d where d.owner_id=auth.uid()),
    'drafts',case when state.allowed and p_include_drafts is true then coalesce((
      select jsonb_agg(jsonb_build_object('id',d.id,'title',d.title,'tried',d.tried,'changed',d.changed,
        'has_clip',public.builder_feed_student_clip_preview(d.id) is not null,
        'clip_held',builder_feed_private.student_gallery_held(d.id),
        'gallery_shared',builder_feed_private.student_gallery_can_watch(d.id,auth.uid()),
        'clip_removal_pending',coalesce(m.removal_started_at is not null,false)) order by d.created_at desc,d.id)
      from builder_feed_private.student_project_drafts d
      left join builder_feed_private.student_clip_reservations m on m.draft_id=d.id
      where d.owner_id=auth.uid()
    ),'[]'::jsonb) else '[]'::jsonb end)
  from (select builder_feed_private.student_project_drafts_allowed(auth.uid()) allowed) state
$$;

revoke all on function public.builder_feed_student_gallery_guardian_state(),
 public.builder_feed_student_gallery_guardian_request(uuid,text,text),public.builder_feed_student_gallery_can_view(),
 public.builder_feed_student_gallery_list(integer),public.builder_feed_student_gallery_share(uuid,boolean),
 public.builder_feed_student_gallery_report(uuid,text),public.builder_feed_student_gallery_report_queue(),
 public.builder_feed_student_gallery_review(uuid,text),public.builder_feed_student_clip_access(uuid,boolean)
 from public,anon,authenticated,service_role;
grant execute on function public.builder_feed_student_gallery_guardian_state(),
 public.builder_feed_student_gallery_guardian_request(uuid,text,text),public.builder_feed_student_gallery_can_view(),
 public.builder_feed_student_gallery_list(integer),public.builder_feed_student_gallery_share(uuid,boolean),
 public.builder_feed_student_gallery_report(uuid,text),public.builder_feed_student_gallery_report_queue(),
 public.builder_feed_student_gallery_review(uuid,text),public.builder_feed_student_clip_access(uuid,boolean)
 to authenticated;

-- Same authorization as the Feed and its byte-serving route. The exact handle
-- is opt-in at share time; no names, handles, owner IDs or private titles are returned.
create function public.builder_feed_student_project_search(p_handle text)
returns jsonb language sql stable security definer set search_path='' as $$
  with q as (
    select lower(ltrim(btrim(p_handle),'@')) handle
    where char_length(p_handle) between 3 and 31 and lower(btrim(p_handle)) ~ '^@?[a-z][a-z0-9_]{2,29}$'
      and builder_feed_private.student_gallery_may_view(auth.uid())
  )
  select coalesce((
    select jsonb_agg(r.draft order by r.shared_at desc,r.draft) from (
      select s.draft,s.shared_at
      from q join builder_feed_private.student_gallery_posts s on s.search_handle=q.handle
      join builder_feed_private.student_project_drafts d on d.id=s.draft
      join public.profiles p on p.id=d.owner_id and lower(p.username::text)=q.handle
      where builder_feed_private.student_gallery_can_watch(s.draft,auth.uid())
      order by s.shared_at desc,s.draft limit 8
    ) r
  ),'[]'::jsonb)
$$;
create function public.builder_feed_student_project_focus(p_draft uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select builder_feed_private.student_gallery_can_watch(p_draft,auth.uid())
$$;
revoke all on function public.builder_feed_student_project_search(text),public.builder_feed_student_project_focus(uuid) from public,anon,authenticated,service_role;
grant execute on function public.builder_feed_student_project_search(text),public.builder_feed_student_project_focus(uuid) to authenticated;
