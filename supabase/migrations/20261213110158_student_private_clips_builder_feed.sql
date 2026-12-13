-- A distinct private, author-only media purpose. Both rollout switches remain off.
alter table builder_feed_private.student_project_settings
  add column clips_open boolean not null default false;
create table builder_feed_private.student_clip_permissions (
  guardian_link uuid primary key references builder_feed_private.student_project_permissions(guardian_link) on delete cascade,
  notice_version text not null check (notice_version='student-private-project-video-v1'),
  verified_at timestamptz not null,
  expires_at timestamptz not null check (expires_at > verified_at),
  review_receipt uuid not null,
  revoked_at timestamptz
);
create table builder_feed_private.student_clip_reservations (
  -- Keep a private cleanup pointer after account erasure; never block profile deletion.
  draft_id uuid primary key,
  owner_id uuid not null,
  reserved_at timestamptz not null default now(),
  removal_started_at timestamptz
);
create table builder_feed_private.student_clip_quota_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  reserved_at timestamptz not null default now()
);
create index student_clip_quota_owner_time_idx
  on builder_feed_private.student_clip_quota_events(owner_id,reserved_at desc);
alter table builder_feed_private.student_clip_permissions enable row level security;
alter table builder_feed_private.student_clip_reservations enable row level security;
alter table builder_feed_private.student_clip_quota_events enable row level security;
revoke all on builder_feed_private.student_clip_permissions,
  builder_feed_private.student_clip_reservations,builder_feed_private.student_clip_quota_events
  from public,anon,authenticated,service_role;

create function builder_feed_private.student_clip_allowed(p_user uuid)
returns boolean language sql stable set search_path='' as $$
  select builder_feed_private.student_project_drafts_allowed(p_user)
    and exists(select 1 from builder_feed_private.student_project_settings where singleton and clips_open)
    and exists(
      select 1 from builder_feed_private.student_clip_permissions c
      join builder_feed_private.student_project_permissions p using(guardian_link)
      where c.guardian_link in (select builder_feed_private.student_project_live_links(null,p_user))
        and p.withdrawn_at is null and p.review_receipt is not null and p.verified_at<=now() and p.expires_at>now()
        and c.verified_at>=p.verified_at and c.verified_at<=now() and c.expires_at>now() and c.revoked_at is null
    )
$$;
revoke all on function builder_feed_private.student_clip_allowed(uuid) from public,anon,authenticated,service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('student-project-clips','student-project-clips',false,2097152,array['video/mp4','video/webm']);

create function public.builder_feed_student_clip_reserve(p_draft uuid)
returns text language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); reservation builder_feed_private.student_clip_reservations%rowtype;
begin
  if uid is null or not builder_feed_private.student_clip_allowed(uid) then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text,821037));
  if not exists(select 1 from builder_feed_private.student_project_drafts where id=p_draft and owner_id=uid) then return null; end if;
  select * into reservation from builder_feed_private.student_clip_reservations where draft_id=p_draft and owner_id=uid for update;
  if found then
    if reservation.removal_started_at is not null or exists(select 1 from storage.objects
       where bucket_id='student-project-clips' and name=uid::text||'/'||p_draft::text) then return null; end if;
    if reservation.reserved_at>now()-interval '10 minutes' then return uid::text||'/'||p_draft::text; end if;
  end if;
  if (select count(*) from builder_feed_private.student_clip_quota_events where owner_id=uid and reserved_at>now()-interval '1 day')>=5 then return null; end if;
  insert into builder_feed_private.student_clip_quota_events(owner_id) values(uid);
  insert into builder_feed_private.student_clip_reservations(draft_id,owner_id)
    values(p_draft,uid) on conflict(draft_id) do update set reserved_at=now();
  return uid::text||'/'||p_draft::text;
end $$;

-- No SELECT policy: an authenticated user cannot mint a bearer playback link.
-- Row lock serialises policy writes with starting removal.
create function public.builder_feed_student_clip_storage_insert(p_name text)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); upload_path text[]:=string_to_array(p_name,'/');
begin
  if uid is null or not builder_feed_private.student_clip_allowed(uid)
    or coalesce(array_length(upload_path,1),0)<>2 or upload_path[1] is distinct from uid::text
    or upload_path[2]!~'^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  then return false; end if;
  perform 1 from builder_feed_private.student_clip_reservations m
    where m.draft_id=upload_path[2]::uuid and m.owner_id=uid
      and m.removal_started_at is null and m.reserved_at>now()-interval '10 minutes'
    for update;
  return found;
end $$;
create policy student_project_clips_no_direct_read on storage.objects as restrictive for select to anon,authenticated
  using (bucket_id<>'student-project-clips');
create policy student_project_clips_insert on storage.objects for insert to authenticated
  with check(bucket_id='student-project-clips' and public.builder_feed_student_clip_storage_insert(name));

create function public.builder_feed_student_clip_preview(p_draft uuid)
returns text language sql stable security definer set search_path='' as $$
  select m.owner_id::text||'/'||m.draft_id::text from builder_feed_private.student_clip_reservations m
  where m.draft_id=p_draft and m.owner_id=auth.uid() and m.removal_started_at is null
    and builder_feed_private.student_clip_allowed(auth.uid())
    and exists(select 1 from storage.objects o
      where o.bucket_id='student-project-clips' and o.name=m.owner_id::text||'/'||m.draft_id::text)
$$;

-- An owner can begin removal even if they can no longer preview.
create function public.builder_feed_student_clip_begin_remove(p_draft uuid)
returns text[] language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); paths text[];
begin
  if uid is null then return '{}'::text[]; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text,821037));
  with closed as (
    update builder_feed_private.student_clip_reservations
      set removal_started_at=coalesce(removal_started_at,now())
      where owner_id=uid and (p_draft is null or draft_id=p_draft)
      returning draft_id
  )
  select coalesce(array_agg(uid::text||'/'||draft_id::text),'{}'::text[]) into paths from closed;
  return paths;
end $$;

-- Service calls this only after storage removal. An existing object blocks teardown.
create function public.builder_feed_student_clip_finalize_remove(p_owner uuid,p_draft uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_owner::text,821037));
  delete from builder_feed_private.student_clip_reservations m
    where m.owner_id=p_owner and (p_draft is null or m.draft_id=p_draft)
      and m.removal_started_at is not null and not exists(select 1 from storage.objects o
        where o.bucket_id='student-project-clips' and o.name=m.owner_id::text||'/'||m.draft_id::text);
  return not exists(select 1 from builder_feed_private.student_clip_reservations
    where owner_id=p_owner and (p_draft is null or draft_id=p_draft));
end $$;

create or replace function public.builder_feed_student_remove(p_draft uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
  if uid is null then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text,821037));
  if exists(select 1 from builder_feed_private.student_clip_reservations
     where owner_id=uid and (p_draft is null or draft_id=p_draft))
  then return false; end if;
  delete from builder_feed_private.student_project_drafts
    where owner_id=uid and (p_draft is null or id=p_draft);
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
        'clip_removal_pending',coalesce(m.removal_started_at is not null,false)) order by d.created_at desc,d.id)
      from builder_feed_private.student_project_drafts d
      left join builder_feed_private.student_clip_reservations m on m.draft_id=d.id
      where d.owner_id=auth.uid()
    ),'[]'::jsonb) else '[]'::jsonb end)
  from (select builder_feed_private.student_project_drafts_allowed(auth.uid()) allowed) state
$$;

revoke all on function public.builder_feed_student_clip_reserve(uuid),
 public.builder_feed_student_clip_storage_insert(text),public.builder_feed_student_clip_preview(uuid),
 public.builder_feed_student_clip_begin_remove(uuid),public.builder_feed_student_clip_finalize_remove(uuid,uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.builder_feed_student_clip_reserve(uuid),
 public.builder_feed_student_clip_storage_insert(text),public.builder_feed_student_clip_preview(uuid),
 public.builder_feed_student_clip_begin_remove(uuid) to authenticated;
grant execute on function public.builder_feed_student_clip_finalize_remove(uuid,uuid) to service_role;
