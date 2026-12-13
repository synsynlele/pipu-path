-- Purpose-specific request and withdrawal. These are not proof of identity and cannot approve access.
alter table builder_feed_private.youth_preview_settings add column intake_open boolean not null default false;
create table builder_feed_private.youth_preview_requests (
  guardian_request_id uuid primary key references public.guardian_authorization_requests(id) on delete cascade,
  requested_at timestamptz not null default now(),
  withdrawn_at timestamptz check (withdrawn_at >= requested_at),
  notice_version text not null check (notice_version='reviewed-feed-viewing-v1')
);
alter table builder_feed_private.youth_preview_permissions
  add column review_receipt uuid;
alter table builder_feed_private.youth_preview_requests enable row level security;
revoke all on builder_feed_private.youth_preview_requests from public,anon,authenticated,service_role;

create function builder_feed_private.youth_preview_guardian_links(p_guardian uuid)
returns setof uuid
language sql stable security definer set search_path='' as $$
  select g.id from public.guardian_authorization_requests g
  join public.profiles youth on youth.id=g.minor_user_id
  join public.profiles adult on adult.id=g.guardian_user_id
  join auth.users a on a.id=adult.id
  join public.onboarding_checkpoints o on o.user_id=adult.id and o.status='completed'
  where g.guardian_user_id=p_guardian and g.status='granted' and g.revoked_at is null and g.granted_at is not null
    and g.guardian_relationship in ('parent','legal_guardian')
    and youth.is_minor and youth.age_band in ('13_15','16_17') and youth.account_status='active' and youth.deleted_at is null
    and not adult.is_minor and adult.age_band in ('18_24','25_plus') and adult.account_status='active'
    and adult.deleted_at is null and not adult.safeguarding_review_required
    and a.email_confirmed_at is not null and a.deleted_at is null and coalesce(a.banned_until<=now(),true)
$$;
revoke all on function builder_feed_private.youth_preview_guardian_links(uuid) from public,anon,authenticated,service_role;

create function public.builder_feed_youth_intake_status() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'open', exists (select 1 from builder_feed_private.youth_preview_settings where intake_open),
    'requests', coalesce(jsonb_agg(jsonb_build_object('link',s.guardian_request_id,'state',
      case when s.withdrawn_at is not null then 'withdrawn'
           when p.revoked_at is not null then 'closed'
           when p.review_receipt is not null and p.verified_at >= s.requested_at and p.expires_at > now() then 'approved'
           when p.verified_at >= s.requested_at and p.expires_at <= now() then 'expired'
           else 'pending' end)), '[]'::jsonb)
  ) from builder_feed_private.youth_preview_requests s
  left join builder_feed_private.youth_preview_permissions p using (guardian_request_id)
  where s.guardian_request_id in (select builder_feed_private.youth_preview_guardian_links(auth.uid()))
$$;

create function public.builder_feed_youth_intake(p_link uuid,p_action text,p_notice_version text default null) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or p_action is null
     or p_action not in ('request','withdraw') then return false; end if;
  perform 1 from public.guardian_authorization_requests g
    where g.id=p_link and g.guardian_user_id=auth.uid() for update;
  if not found or not exists (
    select 1 from builder_feed_private.youth_preview_guardian_links(auth.uid()) as links(id) where links.id=p_link
  ) then return false; end if;
  if p_action='withdraw' then
    update builder_feed_private.youth_preview_requests
      set withdrawn_at=now() where guardian_request_id=p_link and withdrawn_at is null;
    update builder_feed_private.youth_preview_permissions
      set revoked_at=now() where guardian_request_id=p_link and revoked_at is null;
    return true;
  end if;
  if p_notice_version is distinct from 'reviewed-feed-viewing-v1'
     or not exists (select 1 from builder_feed_private.youth_preview_settings where intake_open)
  then return false; end if;
  insert into builder_feed_private.youth_preview_requests(guardian_request_id,notice_version)
    values(p_link,'reviewed-feed-viewing-v1')
    on conflict(guardian_request_id) do update set requested_at=now(),withdrawn_at=null,notice_version=excluded.notice_version
    where youth_preview_requests.withdrawn_at is not null;
  return true;
end
$$;

revoke all on function public.builder_feed_youth_intake_status(), public.builder_feed_youth_intake(uuid,text,text)
  from public,anon,authenticated,service_role;
grant execute on function public.builder_feed_youth_intake_status(), public.builder_feed_youth_intake(uuid,text,text)
  to authenticated;

create or replace function public.builder_feed_youth_preview_allowed() returns boolean
language sql stable security definer set search_path='' as $$
  select exists (select 1 from builder_feed_private.youth_preview_settings where enabled)
  and exists (
    select 1 from public.profiles teen
    join auth.users youth_user on youth_user.id=teen.id
    join public.onboarding_checkpoints o on o.user_id=teen.id
    join public.guardian_authorization_requests g on g.minor_user_id=teen.id
    join builder_feed_private.youth_preview_permissions p on p.guardian_request_id=g.id
    join builder_feed_private.youth_preview_requests r on r.guardian_request_id=g.id
    join public.profiles guardian on guardian.id=g.guardian_user_id
    join auth.users guardian_user on guardian_user.id=guardian.id
    where teen.id=auth.uid()
      and teen.is_minor and teen.age_band in ('13_15','16_17')
      and teen.account_status='active' and teen.deleted_at is null
      and not teen.safeguarding_review_required and o.status='completed'
      and youth_user.email_confirmed_at is not null and youth_user.deleted_at is null
      and coalesce(youth_user.banned_until <= now(),true)
      and g.status='granted' and g.granted_at is not null and g.revoked_at is null
      and g.guardian_relationship in ('parent','legal_guardian')
      and p.verified_at >= g.granted_at and p.verified_at <= now()
      and p.expires_at > now() and p.revoked_at is null
      and r.withdrawn_at is null and p.verified_at >= r.requested_at
      and p.review_receipt is not null and r.notice_version=p.permission_version
      and not guardian.is_minor and guardian.age_band in ('18_24','25_plus')
      and guardian.account_status='active' and guardian.deleted_at is null
      and not guardian.safeguarding_review_required
      and guardian_user.email_confirmed_at is not null and guardian_user.deleted_at is null
      and coalesce(guardian_user.banned_until <= now(),true)
  )
$$;
