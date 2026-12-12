-- A reversible, closed-by-default switch. It does not auto-enrol accounts.
create table builder_feed_private.beta_settings (
  singleton boolean primary key default true check (singleton),
  enrollment_open boolean not null default false
);
insert into builder_feed_private.beta_settings(singleton) values (true);

create table builder_feed_private.beta_acceptances (
  user_id uuid primary key references builder_feed_private.members(user_id) on delete cascade,
  terms_version text not null check (terms_version = 'feed-beta-1'),
  accepted_at timestamptz not null default now()
);
alter table builder_feed_private.beta_settings enable row level security;
alter table builder_feed_private.beta_acceptances enable row level security;

create function builder_feed_private.beta_adult_ready(p_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists (
    select 1
    from public.profiles p
    join public.onboarding_checkpoints o on o.user_id=p.id
    join auth.users u on u.id=p.id
    where p.id=p_id and p.account_status='active' and p.deleted_at is null
      and p.age_band in ('18_24','25_plus') and not p.is_minor
      and not p.safeguarding_review_required and p.username is not null
      and o.status='completed' and u.email_confirmed_at is not null
  )
$$;
revoke all on function builder_feed_private.beta_adult_ready(uuid) from public,anon,authenticated;

create or replace function builder_feed_private.eligible(p_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from builder_feed_private.members m
    join public.profiles p on p.id=m.user_id
    join public.onboarding_checkpoints o on o.user_id=m.user_id
    left join builder_feed_private.beta_acceptances a on a.user_id=m.user_id
    where m.user_id=p_id and p.account_status='active' and p.deleted_at is null
      and p.age_band in ('18_24','25_plus') and o.status='completed'
      and (
        a.user_id is null or (
          builder_feed_private.beta_adult_ready(m.user_id) and
          exists(select 1 from builder_feed_private.beta_settings s where s.enrollment_open)
        )
      )
  )
$$;

create function public.builder_feed_beta_available() returns boolean
language sql stable security definer set search_path='' as $$
  select builder_feed_private.beta_adult_ready(auth.uid())
    and exists(select 1 from builder_feed_private.beta_settings s where s.enrollment_open)
$$;

create function public.builder_feed_join_beta(p_terms_version text) returns boolean
language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid();
begin
  if p_terms_version is distinct from 'feed-beta-1' or
    not public.builder_feed_beta_available()
  then return false; end if;

  -- Only this account's voluntary join can add its member record.
  perform pg_advisory_xact_lock(hashtextextended(uid::text,9));
  if not exists(select 1 from builder_feed_private.members m where m.user_id=uid) then
    insert into builder_feed_private.members(user_id) values(uid);
    insert into builder_feed_private.beta_acceptances(user_id,terms_version)
      values(uid,p_terms_version);
  end if;
  return builder_feed_private.eligible(uid);
end $$;
revoke all on function public.builder_feed_beta_available(), public.builder_feed_join_beta(text)
  from public,anon,authenticated;
grant execute on function public.builder_feed_beta_available(), public.builder_feed_join_beta(text)
  to authenticated;
