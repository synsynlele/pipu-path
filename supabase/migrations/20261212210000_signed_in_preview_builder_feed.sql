-- Reviewed, non-identifying examples only. No existing uploads are copied or exposed.
create table builder_feed_private.preview_settings (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false
);
insert into builder_feed_private.preview_settings(singleton) values(true);

create table builder_feed_private.preview_clips (
  id uuid primary key default gen_random_uuid(),
  object_path text not null unique check(object_path ~ '^[0-9a-f-]{36}\.(mp4|webm)$'),
  title text not null check(char_length(title) between 1 and 90),
  reviewed_at timestamptz not null,
  visible boolean not null default false
);
create table builder_feed_private.preview_feedback (
  clip uuid not null references builder_feed_private.preview_clips(id) on delete cascade,
  viewer uuid not null references public.profiles(id) on delete cascade,
  choice text not null check(choice in ('inspired','unclear','report')),
  primary key(clip,viewer,choice)
);
alter table builder_feed_private.preview_settings enable row level security;
alter table builder_feed_private.preview_clips enable row level security;
alter table builder_feed_private.preview_feedback enable row level security;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('builder-preview','builder-preview',false,6291456,array['video/mp4','video/webm']);

create function builder_feed_private.preview_allowed(p_viewer uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from builder_feed_private.preview_settings s where s.enabled)
    and exists(
      select 1 from public.profiles p
      join public.onboarding_checkpoints o on o.user_id=p.id
      where p.id=p_viewer and p.account_status='active' and p.deleted_at is null
        and not p.safeguarding_review_required and o.status='completed'
        and (p.age_band in ('18_24','25_plus') or (
          p.is_minor and exists (
            select 1 from public.guardian_authorization_requests g
            join public.profiles guardian on guardian.id=g.guardian_user_id
            where g.minor_user_id=p.id and g.status='granted' and g.granted_at is not null
              and g.revoked_at is null and g.guardian_relationship in ('parent','legal_guardian')
              and guardian.age_band in ('18_24','25_plus')
              and guardian.account_status='active' and guardian.deleted_at is null
          )
        ))
    )
$$;
revoke all on function builder_feed_private.preview_allowed(uuid) from public,anon,authenticated;

create function public.builder_feed_preview_object(p_name text) returns boolean
language sql stable security definer set search_path='' as $$
  select builder_feed_private.preview_allowed(auth.uid())
    and exists(select 1 from builder_feed_private.preview_clips c where c.object_path=p_name and c.visible
      and not exists(select 1 from builder_feed_private.preview_feedback f
        where f.clip=c.id and f.viewer=auth.uid() and f.choice='report'))
$$;
create policy builder_feed_preview_read on storage.objects for select to authenticated
using(bucket_id='builder-preview' and public.builder_feed_preview_object(name));

create function public.builder_feed_preview_list() returns jsonb
language sql stable security definer set search_path='' as $$
  select case when not builder_feed_private.preview_allowed(auth.uid()) then null else
    coalesce(jsonb_agg(to_jsonb(p) order by p.reviewed_at desc,p.id),'[]'::jsonb) end
  from (
    select c.id,c.title,c.object_path,c.reviewed_at from builder_feed_private.preview_clips c
    where c.visible and not exists(select 1 from builder_feed_private.preview_feedback f
      where f.clip=c.id and f.viewer=auth.uid() and f.choice='report')
    order by c.reviewed_at desc,c.id limit 8
  ) p
$$;

create function public.builder_feed_preview_feedback(p_clip uuid,p_choice text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if not builder_feed_private.preview_allowed(auth.uid())
     or p_choice is null or p_choice not in ('inspired','unclear','report')
     or not exists(select 1 from builder_feed_private.preview_clips c where c.id=p_clip and c.visible)
  then return false; end if;
  insert into builder_feed_private.preview_feedback(clip,viewer,choice)
  values(p_clip,auth.uid(),p_choice) on conflict do nothing;
  return true;
end $$;

create function public.builder_feed_preview_reports() returns jsonb
language sql stable security definer set search_path='' as $$
  select case when not public.builder_feed_can_review() then null else
    coalesce(jsonb_agg(to_jsonb(p) order by p.reports desc,p.id),'[]'::jsonb) end
  from (
    select c.id,c.title,
      count(*) filter(where f.choice='report') reports,
      count(*) filter(where f.choice='inspired') inspired,
      count(*) filter(where f.choice='unclear') unclear
    from builder_feed_private.preview_clips c
    join builder_feed_private.preview_feedback f on f.clip=c.id
    where c.visible and public.builder_feed_can_review()
    group by c.id order by reports desc,c.id limit 30
  ) p
$$;

create function public.builder_feed_preview_hide(p_clip uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if not public.builder_feed_can_review() then return false; end if;
  update builder_feed_private.preview_clips c set visible=false
  where c.id=p_clip and c.visible and exists(
    select 1 from builder_feed_private.preview_feedback f where f.clip=c.id and f.choice='report'
  );
  return found;
end $$;

revoke all on function public.builder_feed_preview_object(text),
  public.builder_feed_preview_list(), public.builder_feed_preview_feedback(uuid,text),
  public.builder_feed_preview_reports(), public.builder_feed_preview_hide(uuid)
  from public,anon,authenticated;
grant execute on function public.builder_feed_preview_object(text),
  public.builder_feed_preview_list(), public.builder_feed_preview_feedback(uuid,text),
  public.builder_feed_preview_reports(), public.builder_feed_preview_hide(uuid)
  to authenticated;

-- The synthetic starter is served from a session-checked app route, not a public
-- URL or an existing user's upload. Remains hidden until explicit pilot launch.
insert into builder_feed_private.preview_clips(id,object_path,title,reviewed_at)
values (
  '4c552aba-01ab-4839-8e98-1c4eb149b64c',
  '4c552aba-01ab-4839-8e98-1c4eb149b64c.mp4',
  'Give every pencil a place to return',
  now()
);
