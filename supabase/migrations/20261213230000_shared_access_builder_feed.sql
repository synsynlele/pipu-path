-- Existing private learning and project permissions do not grant shared Feed access.
create table builder_feed_private.shared_guardian_access (
  builder uuid primary key references public.profiles(id) on delete cascade,
  request_id uuid not null unique default gen_random_uuid(),
  notice text not null check (notice = 'shared-feed-guardian-v1'),
  public_posts boolean not null default false,
  pending_name text,
  requested_at timestamptz not null default now(),
  decision text not null default 'pending' check (decision in ('pending','approved','declined','withdrawn')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  expires_at timestamptz,
  check ((decision = 'pending') = (pending_name is not null)),
  check (decision <> 'approved' or (reviewed_at is not null and expires_at > reviewed_at))
);
alter table builder_feed_private.shared_guardian_access enable row level security;
revoke all on builder_feed_private.shared_guardian_access from public, anon, authenticated, service_role;

create function builder_feed_private.shared_guardian_ready(p_builder uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    join auth.users u on u.id = p.id
    join public.onboarding_checkpoints o on o.user_id = p.id
    where p.id = p_builder and p.is_minor and p.age_band in ('under_13','13_15','16_17')
      and p.account_status = 'active' and p.deleted_at is null
      and not p.safeguarding_review_required and p.username is not null
      and o.status = 'completed' and u.email_confirmed_at is not null
      and u.deleted_at is null and coalesce(u.banned_until <= now(), true)
  )
$$;

create function builder_feed_private.shared_guardian_approved(p_builder uuid)
returns boolean language sql stable set search_path = '' as $$
  select builder_feed_private.shared_guardian_ready(p_builder)
    and exists (
      select 1 from builder_feed_private.shared_guardian_access a
      where a.builder = p_builder and a.decision = 'approved'
        and a.reviewed_at <= now() and a.expires_at > now()
    )
$$;

create function public.builder_feed_shared_guardian_status()
returns text language sql stable security definer set search_path = '' as $$
  select case when not builder_feed_private.shared_guardian_ready(auth.uid()) then 'unavailable'
    else coalesce((
      select case
        when a.decision = 'approved' and a.expires_at <= now() then 'expired'
        when a.decision = 'pending' and a.requested_at <= now() - interval '14 days' then 'expired'
        else a.decision end
      from builder_feed_private.shared_guardian_access a where a.builder = auth.uid()
    ), 'ready') end
$$;

create function public.builder_feed_request_shared_guardian(
  p_name text, p_notice text, p_public boolean, p_withdraw boolean
) returns boolean language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); guardian_name text := btrim(p_name); changed boolean;
begin
  if actor is null or p_withdraw is null then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,23999));
  if p_withdraw then
    update builder_feed_private.shared_guardian_access
    set decision = 'withdrawn', pending_name = null, expires_at = null
    where builder = actor and decision in ('approved','pending');
    changed := found;
  else
    if not builder_feed_private.shared_guardian_ready(actor)
      or p_notice is distinct from 'shared-feed-guardian-v1'
      or p_public is null or guardian_name is null
      or char_length(guardian_name) not between 2 and 120
      or guardian_name ~ '[[:cntrl:][:digit:]@/:]' or guardian_name !~ '[[:alpha:]]'
      then return false;
    end if;
    insert into builder_feed_private.shared_guardian_access(builder,notice,public_posts,pending_name)
    values (actor,p_notice,p_public,guardian_name)
    on conflict (builder) do update set
      request_id = gen_random_uuid(), notice = excluded.notice, public_posts = excluded.public_posts,
      pending_name = excluded.pending_name, requested_at = now(),
      decision = 'pending', reviewed_by = null, reviewed_at = null, expires_at = null
    where shared_guardian_access.decision in ('withdrawn','declined')
      or (shared_guardian_access.decision = 'approved' and shared_guardian_access.expires_at <= now())
      or (shared_guardian_access.decision = 'pending' and shared_guardian_access.requested_at <= now() - interval '14 days');
    changed := found;
  end if;
  -- Reconsent never republishes previous public clips.
  if changed then
    delete from builder_feed_private.welcome_clips w using builder_feed_private.posts p
    where w.post = p.id and p.author_id = actor;
  end if;
  return changed;
end
$$;

create function public.builder_feed_shared_guardian_queue(p_offset integer, p_approved boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when not builder_feed_private.student_gallery_operator_allowed(auth.uid()) then null
    else coalesce((select jsonb_agg(to_jsonb(result)) from (
      select a.request_id, a.pending_name, a.public_posts, a.notice, p.username::text as student_handle
      from builder_feed_private.shared_guardian_access a join public.profiles p on p.id = a.builder
      where (not p_approved and a.decision = 'pending' and a.requested_at > now() - interval '14 days')
        or (p_approved and a.decision = 'approved' and a.expires_at > now())
      order by a.requested_at,a.request_id limit 20 offset greatest(0,least(coalesce(p_offset,0),980))
    ) result), '[]'::jsonb) end
$$;

create function public.builder_feed_review_shared_guardian(p_request uuid, p_choice text, p_verified boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); target uuid;
begin
  if not builder_feed_private.student_gallery_operator_allowed(actor)
    or p_choice is null or p_choice not in ('approve','decline','revoke') then return false; end if;
  select a.builder into target from builder_feed_private.shared_guardian_access a where a.request_id = p_request;
  if target is null or target = actor then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(target::text,23999));
  if not builder_feed_private.student_gallery_operator_allowed(actor)
    or (p_choice = 'approve' and (p_verified is not true or not builder_feed_private.shared_guardian_ready(target)))
    then return false;
  end if;
  update builder_feed_private.shared_guardian_access
  set decision = case p_choice when 'approve' then 'approved' when 'decline' then 'declined' else 'withdrawn' end,
      pending_name = null, reviewed_at = now(), reviewed_by = actor,
      expires_at = case when p_choice = 'approve' then now() + interval '365 days' else null end
  where builder = target and request_id = p_request
    and ((p_choice = 'revoke' and decision = 'approved')
      or (p_choice <> 'revoke' and decision = 'pending' and requested_at > now() - interval '14 days'));
  if not found then return false; end if;
  if p_choice = 'approve' then
    insert into builder_feed_private.members(user_id) values (target) on conflict do nothing;
  elsif p_choice = 'revoke' then
    delete from builder_feed_private.welcome_clips w using builder_feed_private.posts p
    where w.post = p.id and p.author_id = target;
  end if;
  return true;
end
$$;

-- Route both consent paths through the existing member, storage and interaction policies.
create or replace function builder_feed_private.eligible(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from builder_feed_private.members m
    join public.profiles p on p.id = m.user_id
    join public.onboarding_checkpoints o on o.user_id = m.user_id
    left join builder_feed_private.beta_acceptances a on a.user_id = m.user_id
    where m.user_id = p_id and p.account_status = 'active' and p.deleted_at is null
      and o.status = 'completed'
      and (
        (not p.is_minor and p.age_band in ('18_24','25_plus')
          and (a.user_id is null or (builder_feed_private.beta_adult_ready(m.user_id)
            and exists(select 1 from builder_feed_private.beta_settings s where s.enrollment_open))))
        or (p.is_minor and builder_feed_private.shared_guardian_approved(p.id))
      )
  )
$$;

-- The legacy function name is used by profile, search and follow RPCs.
create or replace function builder_feed_private.profile_adult(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select builder_feed_private.eligible(p_user) and exists (
    select 1 from public.profiles p where p.id = p_user and not p.safeguarding_review_required
  )
$$;

create or replace function builder_feed_private.welcome_eligible(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select builder_feed_private.profile_adult(p_user) and exists (
    select 1 from public.profiles p where p.id = p_user
      and (not p.is_minor or exists(
        select 1 from builder_feed_private.shared_guardian_access a
        where a.builder = p.id and a.public_posts and a.decision = 'approved' and a.expires_at > now()
      ))
  )
$$;

revoke all on function builder_feed_private.shared_guardian_ready(uuid),
  builder_feed_private.shared_guardian_approved(uuid) from public,anon,authenticated,service_role;
revoke all on function public.builder_feed_shared_guardian_status(),
  public.builder_feed_request_shared_guardian(text,text,boolean,boolean),
  public.builder_feed_shared_guardian_queue(integer,boolean),
  public.builder_feed_review_shared_guardian(uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.builder_feed_shared_guardian_status(),
  public.builder_feed_request_shared_guardian(text,text,boolean,boolean),
  public.builder_feed_shared_guardian_queue(integer,boolean),
  public.builder_feed_review_shared_guardian(uuid,text,boolean) to authenticated;

-- Reuse the existing scheduled cleanup for expired verification requests.
create or replace function builder_feed_private.expire_student_guardian_on_device_names()
returns void language sql set search_path = '' as $$
  update builder_feed_private.student_guardian_on_device
    set status = 'declined', pending_name = null
    where status = 'pending' and acknowledged_at <= now() - interval '14 days';
  update builder_feed_private.shared_guardian_access
    set decision = 'declined', pending_name = null
    where decision = 'pending' and requested_at <= now() - interval '14 days';
$$;

-- New accounts can enter the same product once their applicable consent is collected.
update builder_feed_private.adult_intake_settings set cutoff = null where singleton;
