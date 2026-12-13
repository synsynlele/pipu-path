-- Student project planning is separate from adult Feed eligibility and is off by default.
create table builder_feed_private.student_project_settings (
  singleton boolean primary key default true check (singleton),
  intake_open boolean not null default false,
  drafts_open boolean not null default false
);
insert into builder_feed_private.student_project_settings default values;

create table builder_feed_private.student_project_permissions (
  guardian_link uuid primary key references public.guardian_authorization_requests(id) on delete cascade,
  notice_version text not null check (notice_version = 'student-private-drafts-v1'),
  requested_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  verified_at timestamptz,
  expires_at timestamptz,
  review_receipt uuid,
  check ((verified_at is null and expires_at is null and review_receipt is null)
     or (verified_at is not null and expires_at is not null and review_receipt is not null
         and verified_at >= requested_at and expires_at > verified_at)),
  check (withdrawn_at is null or withdrawn_at >= requested_at)
);

create table builder_feed_private.student_project_drafts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  tried text not null check (char_length(tried) between 1 and 240),
  changed text not null check (char_length(changed) between 1 and 240),
  created_at timestamptz not null default now()
);
create index student_project_owner_created_idx
  on builder_feed_private.student_project_drafts (owner_id, created_at desc, id);
alter table builder_feed_private.student_project_settings enable row level security;
alter table builder_feed_private.student_project_permissions enable row level security;
alter table builder_feed_private.student_project_drafts enable row level security;
revoke all on builder_feed_private.student_project_settings,
  builder_feed_private.student_project_permissions,
  builder_feed_private.student_project_drafts from public,anon,authenticated,service_role;

create function builder_feed_private.student_project_live_links(p_guardian uuid, p_student uuid)
returns setof uuid language sql stable set search_path='' as $$
  select g.id from public.guardian_authorization_requests g
  join public.profiles s on s.id=g.minor_user_id
  join public.profiles a on a.id=g.guardian_user_id
  join auth.users su on su.id=s.id
  join auth.users au on au.id=a.id
  where (p_guardian is not null or p_student is not null)
    and (p_guardian is null or p_guardian=g.guardian_user_id)
    and (p_student is null or p_student=g.minor_user_id)
    and g.status='granted' and g.granted_at is not null and g.revoked_at is null
    and g.guardian_relationship in ('parent','legal_guardian')
    and s.is_minor and s.age_band in ('13_15','16_17')
    and s.account_status='active' and s.deleted_at is null and not s.safeguarding_review_required
    and not a.is_minor and a.age_band in ('18_24','25_plus')
    and a.account_status='active' and a.deleted_at is null and not a.safeguarding_review_required
    and su.email_confirmed_at is not null and su.deleted_at is null and coalesce(su.banned_until<=now(),true)
    and au.email_confirmed_at is not null and au.deleted_at is null and coalesce(au.banned_until<=now(),true)
    and exists(select 1 from public.onboarding_checkpoints o where o.user_id=s.id and o.status='completed')
    and exists(select 1 from public.onboarding_checkpoints o where o.user_id=a.id and o.status='completed')
$$;
create function builder_feed_private.student_project_drafts_allowed(p_student uuid)
returns boolean language sql stable set search_path='' as $$
  select p_student is not null
    and exists(select 1 from builder_feed_private.student_project_settings where singleton and drafts_open)
    and exists(
      select 1 from builder_feed_private.student_project_permissions v
      join public.guardian_authorization_requests g on g.id=v.guardian_link
      where v.guardian_link in (select builder_feed_private.student_project_live_links(null,p_student))
        and v.notice_version='student-private-drafts-v1' and v.withdrawn_at is null
        and v.verified_at>=g.granted_at and v.verified_at<=now() and v.expires_at>now()
        and v.review_receipt is not null
    )
$$;
revoke all on function builder_feed_private.student_project_live_links(uuid,uuid),
 builder_feed_private.student_project_drafts_allowed(uuid) from public,anon,authenticated,service_role;

create function public.builder_feed_student_guardian_state()
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'open',exists(select 1 from builder_feed_private.student_project_settings where singleton and intake_open),
    'requests',coalesce(jsonb_agg(jsonb_build_object('link',p.guardian_link,'state',
      case when p.withdrawn_at is not null then 'withdrawn'
           when p.expires_at<=now() then 'expired'
           when p.verified_at<=now() and p.review_receipt is not null then 'approved'
           else 'pending' end)), '[]'::jsonb))
  from builder_feed_private.student_project_permissions p
  where auth.uid() is not null and
    p.guardian_link in (select builder_feed_private.student_project_live_links(auth.uid(),null))
$$;

create function public.builder_feed_student_guardian_request(p_link uuid,p_action text,p_notice text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
  if uid is null or p_action is null or p_action not in ('request','withdraw') then return false; end if;
  perform 1 from public.guardian_authorization_requests where id=p_link and guardian_user_id=uid for update;
  if not found then return false; end if;
  if p_action='withdraw' then
    update builder_feed_private.student_project_permissions set withdrawn_at=now()
      where guardian_link=p_link and withdrawn_at is null;
    return true;
  end if;
  if p_notice is distinct from 'student-private-drafts-v1'
    or not exists(select 1 from builder_feed_private.student_project_settings where singleton and intake_open)
    or not exists(select 1 from builder_feed_private.student_project_live_links(uid,null) x where x=p_link)
  then return false; end if;
  insert into builder_feed_private.student_project_permissions(guardian_link,notice_version)
    values(p_link,p_notice)
  on conflict(guardian_link) do update set requested_at=now(),withdrawn_at=null,
    verified_at=null,expires_at=null,review_receipt=null
    where student_project_permissions.withdrawn_at is not null or student_project_permissions.expires_at<=now();
  return true;
end $$;

create function public.builder_feed_student_mine(p_include_drafts boolean default true)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('allowed',state.allowed,
    'has_saved',exists(select 1 from builder_feed_private.student_project_drafts d where d.owner_id=auth.uid()),
    'drafts',case when state.allowed and p_include_drafts is true then coalesce((
      select jsonb_agg(jsonb_build_object('id',d.id,'title',d.title,'tried',d.tried,'changed',d.changed)
        order by d.created_at desc,d.id)
      from builder_feed_private.student_project_drafts d where d.owner_id=auth.uid()
    ),'[]'::jsonb) else '[]'::jsonb end)
  from (select builder_feed_private.student_project_drafts_allowed(auth.uid()) allowed) state
$$;

create function public.builder_feed_student_save(p_title text,p_tried text,p_changed text)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
  if uid is null then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text,821037));
  perform g.id from public.guardian_authorization_requests g where g.minor_user_id=uid and g.status='granted' order by g.id for update;
  if not builder_feed_private.student_project_drafts_allowed(uid)
    or (select count(*) from builder_feed_private.student_project_drafts where owner_id=uid)>=20
    or not coalesce(char_length(btrim(p_title)) between 1 and 80,false)
    or not coalesce(char_length(btrim(p_tried)) between 1 and 240,false)
    or not coalesce(char_length(btrim(p_changed)) between 1 and 240,false)
  then return false; end if;
  insert into builder_feed_private.student_project_drafts(owner_id,title,tried,changed)
  values(uid,btrim(p_title),btrim(p_tried),btrim(p_changed));
  return true;
end $$;

-- Deletion is deliberately available to the owner even if their permission is withdrawn.
create function public.builder_feed_student_remove(p_draft uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
  if uid is null then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text,821037));
  delete from builder_feed_private.student_project_drafts
    where owner_id=uid and (p_draft is null or id=p_draft);
  return found;
end $$;

revoke all on function public.builder_feed_student_guardian_state(),
 public.builder_feed_student_guardian_request(uuid,text,text),public.builder_feed_student_mine(boolean),
 public.builder_feed_student_save(text,text,text),public.builder_feed_student_remove(uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.builder_feed_student_guardian_state(),
 public.builder_feed_student_guardian_request(uuid,text,text),public.builder_feed_student_mine(boolean),
 public.builder_feed_student_save(text,text,text),public.builder_feed_student_remove(uuid)
 to authenticated;
