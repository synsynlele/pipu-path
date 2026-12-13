-- No changes to existing accounts, guardian authorization, or content access.
-- Keep the intake switch off until the new screen is ready in production.
create table builder_feed_private.adult_intake_settings (
  singleton boolean primary key default true check (singleton),
  cutoff timestamptz
);
alter table builder_feed_private.adult_intake_settings enable row level security;
revoke all on builder_feed_private.adult_intake_settings from public, anon, authenticated, service_role;
insert into builder_feed_private.adult_intake_settings (singleton) values (true);

create function builder_feed_private.adult_intake_applies(actor uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select s.cutoff is not null and (u.created_at is null or u.created_at >= s.cutoff)
     from builder_feed_private.adult_intake_settings s
     left join auth.users u on u.id = actor
     where s.singleton),
    false
  )
$$;
revoke all on function builder_feed_private.adult_intake_applies(uuid) from public, anon, authenticated, service_role;

create function public.pipupath_adult_intake_applies()
returns boolean language sql stable security definer set search_path = '' as $$
  select builder_feed_private.adult_intake_applies(auth.uid())
$$;
revoke all on function public.pipupath_adult_intake_applies() from public, anon, authenticated, service_role;
grant execute on function public.pipupath_adult_intake_applies() to authenticated;

create function builder_feed_private.enforce_adult_intake()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.age_band is not distinct from old.age_band then
      return new;
    end if;
  end if;
  if builder_feed_private.adult_intake_applies(new.id) then
    raise exception 'PIPUPATH_ADULT_INTAKE_REQUIRED' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function builder_feed_private.enforce_adult_intake() from public, anon, authenticated, service_role;

create trigger pipupath_adult_intake
before insert or update of age_band on public.profiles
for each row when (new.age_band in ('under_13','13_15','16_17'))
execute function builder_feed_private.enforce_adult_intake();
