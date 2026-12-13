-- Separate, closed peer-sharing scope. Recipient codes do not grant playback.
alter table builder_feed_private.student_project_settings
  add column peer_open boolean not null default false;
create table builder_feed_private.student_peer_permissions (
  guardian_link uuid primary key references builder_feed_private.student_clip_permissions(guardian_link) on delete cascade,
  notice_version text not null check (notice_version='student-project-peer-sharing-v1'),
  verified_at timestamptz not null,
  expires_at timestamptz not null check (expires_at>verified_at),
  review_receipt uuid not null,
  revoked_at timestamptz
);
create table builder_feed_private.student_peer_codes (
  code_hash bytea primary key,
  recipient uuid not null references public.profiles(id) on delete cascade,
  issued_at timestamptz not null default now(),
  consumed_at timestamptz
);
create index student_peer_codes_recipient_time_idx
  on builder_feed_private.student_peer_codes(recipient,issued_at desc);
create table builder_feed_private.student_peer_grants (
  id uuid primary key default gen_random_uuid(),
  draft uuid not null references builder_feed_private.student_project_drafts(id) on delete cascade,
  recipient uuid not null references public.profiles(id) on delete cascade,
  granted_at timestamptz not null default now(),
  accepted_at timestamptz,
  revoked_at timestamptz,
  unique(draft,recipient)
);
create index student_peer_grant_recipient_idx
  on builder_feed_private.student_peer_grants(recipient,granted_at desc) where revoked_at is null;
create table builder_feed_private.student_peer_reports (
  id uuid primary key default gen_random_uuid(),
  draft uuid not null references builder_feed_private.student_project_drafts(id) on delete cascade,
  reporter uuid not null references public.profiles(id) on delete cascade,
  reason text not null check(reason in ('private_info','unsafe','other')),
  reported_at timestamptz not null default now(),
  reviewed_at timestamptz,
  disposition text check(disposition in ('hide','dismiss')),
  reviewer uuid references public.profiles(id) on delete set null
);
create unique index student_peer_reports_one_pending_idx
  on builder_feed_private.student_peer_reports(draft) where reviewed_at is null;
create index student_peer_reports_clip_time_idx
  on builder_feed_private.student_peer_reports(draft,reported_at desc);
alter table builder_feed_private.student_peer_permissions enable row level security;
alter table builder_feed_private.student_peer_codes enable row level security;
alter table builder_feed_private.student_peer_grants enable row level security;
alter table builder_feed_private.student_peer_reports enable row level security;
revoke all on builder_feed_private.student_peer_permissions,builder_feed_private.student_peer_codes,
  builder_feed_private.student_peer_grants,builder_feed_private.student_peer_reports
  from public,anon,authenticated,service_role;

create function builder_feed_private.student_peer_authorized_since(p_user uuid)
returns timestamptz language sql stable set search_path='' as $$
  select max(s.verified_at) from builder_feed_private.student_peer_permissions s
  join builder_feed_private.student_clip_permissions c using(guardian_link)
  join builder_feed_private.student_project_permissions p using(guardian_link)
  where p_user is not null and builder_feed_private.student_clip_allowed(p_user)
    and exists(select 1 from builder_feed_private.student_project_settings where singleton and peer_open)
    and s.guardian_link in (select builder_feed_private.student_project_live_links(null,p_user))
    and p.withdrawn_at is null and p.verified_at<=now() and p.expires_at>now() and p.review_receipt is not null
    and c.revoked_at is null and c.verified_at>=p.verified_at and c.verified_at<=now() and c.expires_at>now()
    and s.revoked_at is null and s.verified_at>=c.verified_at and s.verified_at<=now() and s.expires_at>now()
$$;
create function builder_feed_private.student_peer_allowed(p_user uuid)
returns boolean language sql stable set search_path='' as $$
  select builder_feed_private.student_peer_authorized_since(p_user) is not null
$$;
create function builder_feed_private.student_peer_blocked(p_owner uuid,p_recipient uuid)
returns boolean language sql stable set search_path='' as $$
  select exists(select 1 from public.builder_blocks
    where (blocker_id=p_owner and blocked_id=p_recipient)
       or (blocker_id=p_recipient and blocked_id=p_owner))
$$;
create function builder_feed_private.student_clip_held(p_draft uuid)
returns boolean language sql stable set search_path='' as $$
  select exists(select 1 from builder_feed_private.student_peer_reports
    where draft=p_draft and (reviewed_at is null or disposition='hide'))
$$;
create function builder_feed_private.student_peer_can_open(p_draft uuid,p_recipient uuid)
returns boolean language sql stable set search_path='' as $$
  select p_recipient is not null and exists(
    select 1 from builder_feed_private.student_peer_grants g
    join builder_feed_private.student_project_drafts d on d.id=g.draft
    join builder_feed_private.student_clip_reservations m on m.draft_id=d.id and m.owner_id=d.owner_id
    where g.draft=p_draft and g.recipient=p_recipient and g.revoked_at is null
      and g.accepted_at>=g.granted_at
      and m.removal_started_at is null
      and g.granted_at>=builder_feed_private.student_peer_authorized_since(g.recipient)
      and g.granted_at>=builder_feed_private.student_peer_authorized_since(d.owner_id)
      and not builder_feed_private.student_peer_blocked(d.owner_id,g.recipient)
      and not builder_feed_private.student_clip_held(d.id)
      and exists(select 1 from storage.objects o
        where o.bucket_id='student-project-clips' and o.name=m.owner_id::text||'/'||m.draft_id::text)
  )
$$;
revoke all on function builder_feed_private.student_peer_allowed(uuid),builder_feed_private.student_peer_authorized_since(uuid),
  builder_feed_private.student_peer_blocked(uuid,uuid),builder_feed_private.student_clip_held(uuid),
  builder_feed_private.student_peer_can_open(uuid,uuid) from public,anon,authenticated,service_role;

-- Recipient generates a one-use pairing code. The database stores only its hash.
create function public.builder_feed_student_peer_code()
returns text language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); code text;
begin
  if uid is null then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text,821038));
  if not builder_feed_private.student_peer_allowed(uid) or
    (select count(*) from builder_feed_private.student_peer_codes
     where recipient=uid and issued_at>now()-interval '1 day')>=5
  then return null; end if;
  delete from builder_feed_private.student_peer_codes
    where recipient=uid and issued_at<=now()-interval '1 day';
  code:=gen_random_uuid()::text;
  insert into builder_feed_private.student_peer_codes(code_hash,recipient) values(sha256(convert_to(code,'UTF8')),uid);
  return code;
end $$;

-- The code chooses its issuer's exact account only. It is never a watch token.
create function public.builder_feed_student_peer_share(p_draft uuid,p_code uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); peer uuid; digest bytea:=sha256(convert_to(p_code::text,'UTF8'));
begin
  if uid is null or digest is null then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text,821037));
  if not builder_feed_private.student_peer_allowed(uid)
     or public.builder_feed_student_clip_preview(p_draft) is null
  then return false; end if;
  select recipient into peer from builder_feed_private.student_peer_codes
    where code_hash=digest and consumed_at is null and issued_at>now()-interval '30 minutes'
      and issued_at>=builder_feed_private.student_peer_authorized_since(recipient)
    for update;
  if peer is null or peer=uid or not builder_feed_private.student_peer_allowed(peer)
    or builder_feed_private.student_peer_blocked(uid,peer) then return false; end if;
  if (select count(*) from builder_feed_private.student_peer_grants
      where draft=p_draft and revoked_at is null)>=5 then return false; end if;
  insert into builder_feed_private.student_peer_grants(draft,recipient) values(p_draft,peer)
  on conflict(draft,recipient) do update set granted_at=now(),revoked_at=null,accepted_at=null;
  update builder_feed_private.student_peer_codes set consumed_at=now() where code_hash=digest;
  return true;
end $$;

create function public.builder_feed_student_peer_accept(p_grant uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
  if uid is null then return false; end if;
  update builder_feed_private.student_peer_grants g set accepted_at=now()
  from builder_feed_private.student_project_drafts d
  join builder_feed_private.student_clip_reservations m on m.draft_id=d.id and m.owner_id=d.owner_id
  where d.id=g.draft and g.id=p_grant and g.recipient=uid and g.revoked_at is null and g.accepted_at is null
    and m.removal_started_at is null and not builder_feed_private.student_clip_held(d.id)
    and not builder_feed_private.student_peer_blocked(d.owner_id,g.recipient)
    and g.granted_at>=builder_feed_private.student_peer_authorized_since(d.owner_id)
    and g.granted_at>=builder_feed_private.student_peer_authorized_since(g.recipient)
    and exists(select 1 from storage.objects o
       where o.bucket_id='student-project-clips' and o.name=m.owner_id::text||'/'||m.draft_id::text);
  return found;
end $$;

-- Owner or recipient can withdraw even with the feature switch or new sharing off.
create function public.builder_feed_student_peer_revoke(p_grant uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
  if uid is null then return false; end if;
  update builder_feed_private.student_peer_grants g set revoked_at=now()
    from builder_feed_private.student_project_drafts d
    where g.id=p_grant and d.id=g.draft and g.revoked_at is null
      and (d.owner_id=uid or g.recipient=uid);
  return found;
end $$;

create function public.builder_feed_student_peer_state()
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('allowed',builder_feed_private.student_peer_allowed(auth.uid()),
    'received',coalesce((
      select jsonb_agg(jsonb_build_object('id',g.id,'draft',g.draft) order by g.granted_at desc,g.id)
      from (select * from builder_feed_private.student_peer_grants
        where recipient=auth.uid() and revoked_at is null
          and builder_feed_private.student_peer_can_open(draft,auth.uid())
        order by granted_at desc,id limit 30) g
    ),'[]'::jsonb),
    'pending',coalesce((
      select jsonb_agg(g.id order by g.granted_at desc,g.id) from (
        select g.id,g.granted_at from builder_feed_private.student_peer_grants g
        join builder_feed_private.student_project_drafts d on d.id=g.draft
        join builder_feed_private.student_clip_reservations m on m.draft_id=d.id and m.owner_id=d.owner_id
        where g.recipient=auth.uid() and g.revoked_at is null and g.accepted_at is null
          and g.granted_at>=builder_feed_private.student_peer_authorized_since(d.owner_id)
          and g.granted_at>=builder_feed_private.student_peer_authorized_since(g.recipient)
          and m.removal_started_at is null and not builder_feed_private.student_clip_held(d.id)
          and not builder_feed_private.student_peer_blocked(d.owner_id,g.recipient)
        order by g.granted_at desc,g.id limit 30
      ) g
    ),'[]'::jsonb),
    'outgoing',coalesce((
      select jsonb_agg(jsonb_build_object('id',g.id,'draft',g.draft,'accepted',g.accepted_at is not null) order by g.granted_at desc,g.id)
      from builder_feed_private.student_peer_grants g
      join builder_feed_private.student_project_drafts d on d.id=g.draft
      where d.owner_id=auth.uid() and g.revoked_at is null
    ),'[]'::jsonb))
$$;

-- At first report, hold playback for both owner and recipients. Neither content
-- nor any reporting person's identity is included in the routine review queue.
create function public.builder_feed_student_peer_report(p_draft uuid,p_reason text)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
  if uid is null or p_reason is null or p_reason not in ('private_info','unsafe','other')
    or not builder_feed_private.student_peer_can_open(p_draft,uid)
  then return false; end if;
  insert into builder_feed_private.student_peer_reports(draft,reporter,reason)
    values(p_draft,uid,p_reason) on conflict(draft) where reviewed_at is null do nothing;
  return found;
end $$;
create function public.builder_feed_student_peer_report_queue()
returns jsonb language sql stable security definer set search_path='' as $$
  select case when not public.builder_feed_can_review() then null else coalesce((
    select jsonb_agg(jsonb_build_object('id',r.id,'draft',r.draft,'reason',r.reason)
      order by r.reported_at,r.id)
    from (select id,draft,reason,reported_at from builder_feed_private.student_peer_reports
      where reviewed_at is null order by reported_at,id limit 30) r
  ),'[]'::jsonb) end
$$;
create function public.builder_feed_student_peer_review(p_report uuid,p_decision text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if not public.builder_feed_can_review() or p_decision is null or p_decision not in ('hide','dismiss')
  then return false; end if;
  update builder_feed_private.student_peer_reports set reviewed_at=now(),reviewer=auth.uid(),disposition=p_decision
    where id=p_report and reviewed_at is null;
  return found;
end $$;

-- Owner path stays private; media route asks this RPC on every request and again
-- after fetching bytes. No public URLs or signed-media grants are minted.
create or replace function public.builder_feed_student_clip_preview(p_draft uuid)
returns text language sql stable security definer set search_path='' as $$
  select m.owner_id::text||'/'||m.draft_id::text from builder_feed_private.student_clip_reservations m
  where m.draft_id=p_draft and m.owner_id=auth.uid() and m.removal_started_at is null
    and builder_feed_private.student_clip_allowed(auth.uid())
    and not builder_feed_private.student_clip_held(m.draft_id)
    and exists(select 1 from storage.objects o
      where o.bucket_id='student-project-clips' and o.name=m.owner_id::text||'/'||m.draft_id::text)
$$;
create function public.builder_feed_student_clip_access(p_draft uuid,p_moderation boolean default false)
returns boolean language sql stable security definer set search_path='' as $$
  select case when p_moderation is true then exists (
    select 1 from builder_feed_private.student_clip_reservations m
    where m.draft_id=p_draft and m.removal_started_at is null
      and public.builder_feed_can_review() and builder_feed_private.student_peer_allowed(m.owner_id)
      and exists(select 1 from builder_feed_private.student_peer_reports r where r.draft=p_draft and r.reviewed_at is null)
  ) else public.builder_feed_student_clip_preview(p_draft) is not null
      or builder_feed_private.student_peer_can_open(p_draft,auth.uid()) end
$$;
-- Resolve storage paths only in the service route, never return the author UUID
-- to an invited account through a client-callable RPC.
create function public.builder_feed_student_clip_service_path(p_draft uuid)
returns text language sql stable security definer set search_path='' as $$
  select m.owner_id::text||'/'||m.draft_id::text from builder_feed_private.student_clip_reservations m
  where m.draft_id=p_draft and m.removal_started_at is null
$$;
revoke all on function public.builder_feed_student_clip_service_path(uuid) from public,anon,authenticated,service_role;
grant execute on function public.builder_feed_student_clip_service_path(uuid) to service_role;

-- Closing/removing an attachment closes its grants. A replacement never inherits viewers.
create or replace function public.builder_feed_student_clip_begin_remove(p_draft uuid)
returns text[] language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); paths text[];
begin
  if uid is null then return '{}'::text[]; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text,821037));
  update builder_feed_private.student_peer_grants g set revoked_at=now()
    from builder_feed_private.student_project_drafts d
    where d.id=g.draft and d.owner_id=uid and g.revoked_at is null and (p_draft is null or d.id=p_draft);
  with closed as (
    update builder_feed_private.student_clip_reservations
      set removal_started_at=coalesce(removal_started_at,now())
      where owner_id=uid and (p_draft is null or draft_id=p_draft)
      returning draft_id
  )
  select coalesce(array_agg(uid::text||'/'||draft_id::text),'{}'::text[]) into paths from closed;
  return paths;
end $$;

create function public.builder_feed_student_peer_guardian_withdraw(p_link uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
  if uid is null then return false; end if;
  update builder_feed_private.student_peer_permissions v set revoked_at=now()
    from public.guardian_authorization_requests g
    where v.guardian_link=g.id and g.id=p_link and g.guardian_user_id=uid and v.revoked_at is null;
  return found;
end $$;

create or replace function public.builder_feed_student_mine(p_include_drafts boolean default true)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('allowed',state.allowed,
    'clips_allowed',case when p_include_drafts then builder_feed_private.student_clip_allowed(auth.uid()) else false end,
    'has_saved',exists(select 1 from builder_feed_private.student_project_drafts d where d.owner_id=auth.uid()),
    'drafts',case when state.allowed and p_include_drafts is true then coalesce((
      select jsonb_agg(jsonb_build_object('id',d.id,'title',d.title,'tried',d.tried,'changed',d.changed,
        'has_clip',public.builder_feed_student_clip_preview(d.id) is not null,
        'clip_held',builder_feed_private.student_clip_held(d.id),
        'clip_removal_pending',coalesce(m.removal_started_at is not null,false)) order by d.created_at desc,d.id)
      from builder_feed_private.student_project_drafts d
      left join builder_feed_private.student_clip_reservations m on m.draft_id=d.id
      where d.owner_id=auth.uid()
    ),'[]'::jsonb) else '[]'::jsonb end)
  from (select builder_feed_private.student_project_drafts_allowed(auth.uid()) allowed) state
$$;

create or replace function public.builder_feed_student_guardian_state()
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'open',exists(select 1 from builder_feed_private.student_project_settings where singleton and intake_open),
    'requests',coalesce(jsonb_agg(jsonb_build_object('link',p.guardian_link,
      'peer_permission',exists(select 1 from builder_feed_private.student_peer_permissions q
        where q.guardian_link=p.guardian_link and q.revoked_at is null),
      'state',case when p.withdrawn_at is not null then 'withdrawn'
           when p.expires_at<=now() then 'expired'
           when p.verified_at<=now() and p.review_receipt is not null then 'approved'
           else 'pending' end)), '[]'::jsonb))
  from builder_feed_private.student_project_permissions p
  where auth.uid() is not null and
    p.guardian_link in (select builder_feed_private.student_project_live_links(auth.uid(),null))
$$;

revoke all on function public.builder_feed_student_peer_code(),public.builder_feed_student_peer_share(uuid,uuid),
  public.builder_feed_student_peer_accept(uuid),public.builder_feed_student_peer_revoke(uuid),public.builder_feed_student_peer_state(),
  public.builder_feed_student_peer_guardian_withdraw(uuid),
  public.builder_feed_student_peer_report(uuid,text),public.builder_feed_student_peer_report_queue(),
  public.builder_feed_student_peer_review(uuid,text),public.builder_feed_student_clip_access(uuid,boolean)
  from public,anon,authenticated,service_role;
grant execute on function public.builder_feed_student_peer_code(),public.builder_feed_student_peer_share(uuid,uuid),
  public.builder_feed_student_peer_accept(uuid),public.builder_feed_student_peer_revoke(uuid),public.builder_feed_student_peer_state(),
  public.builder_feed_student_peer_guardian_withdraw(uuid),
  public.builder_feed_student_peer_report(uuid,text),public.builder_feed_student_peer_report_queue(),
  public.builder_feed_student_peer_review(uuid,text),public.builder_feed_student_clip_access(uuid,boolean)
  to authenticated;
