-- Reviewed learning examples only. No user-generated media, feedback data or social permissions.
create table builder_feed_private.youth_preview_settings (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false
);
insert into builder_feed_private.youth_preview_settings(singleton) values(true);
create table builder_feed_private.youth_preview_permissions (
  guardian_request_id uuid primary key
    references public.guardian_authorization_requests(id) on delete cascade,
  permission_version text not null check (permission_version = 'reviewed-feed-viewing-v1'),
  verified_at timestamptz not null,
  expires_at timestamptz not null check (expires_at > verified_at),
  revoked_at timestamptz check (revoked_at >= verified_at)
);
alter table builder_feed_private.youth_preview_settings enable row level security;
alter table builder_feed_private.youth_preview_permissions enable row level security;
revoke all on builder_feed_private.youth_preview_settings,
  builder_feed_private.youth_preview_permissions from public, anon, authenticated, service_role;

-- Database operator only: no grant or edit path for browsers, app service credentials,
-- ordinary moderators, or private-learning declarations.
create function public.builder_feed_youth_preview_allowed() returns boolean
language sql stable security definer set search_path='' as $$
  select exists (select 1 from builder_feed_private.youth_preview_settings where enabled)
  and exists (
    select 1 from public.profiles teen
    join auth.users youth_user on youth_user.id=teen.id
    join public.onboarding_checkpoints o on o.user_id=teen.id
    join public.guardian_authorization_requests g on g.minor_user_id=teen.id
    join builder_feed_private.youth_preview_permissions p on p.guardian_request_id=g.id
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
      and not guardian.is_minor and guardian.age_band in ('18_24','25_plus')
      and guardian.account_status='active' and guardian.deleted_at is null
      and not guardian.safeguarding_review_required
      and guardian_user.email_confirmed_at is not null and guardian_user.deleted_at is null
      and coalesce(guardian_user.banned_until <= now(),true)
  )
$$;
revoke all on function public.builder_feed_youth_preview_allowed() from public,anon,authenticated;
grant execute on function public.builder_feed_youth_preview_allowed() to authenticated;
