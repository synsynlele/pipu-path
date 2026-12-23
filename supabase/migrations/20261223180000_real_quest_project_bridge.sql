-- Private Real Quest provenance in the existing Project engine.
-- Preserve every legacy relationship and the one-active-project invariant.
alter table public.builder_projects
  add column source_real_build_id uuid unique references public.real_build_attempts(id) on delete cascade,
  alter column source_quest_id drop not null,
  alter column journey_id drop not null,
  alter column mission_id drop not null;
alter table public.builder_projects add constraint builder_project_exactly_one_source check (
  (source_real_build_id is null and source_quest_id is not null and journey_id is not null and mission_id is not null)
  or (source_real_build_id is not null and source_quest_id is null and journey_id is null and mission_id is null)
);

create or replace function public.create_real_quest_builder_project(
  source_attempt_id_input uuid,
  title_input text,
  problem_statement_input text,
  people_served_input text,
  desired_outcome_input text,
  smallest_useful_version_input text,
  success_signal_input text,
  target_date_input date,
  milestones_input jsonb
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  source_attempt public.real_build_attempts%rowtype;
  existing_id uuid;
  milestone_item jsonb;
  expected_order integer := 1;
  project_id uuid;
begin
  if actor is null then
    raise exception 'PROJECT_ACCESS_DENIED' using errcode = 'P0001';
  end if;

  -- Same private-learning authorization as Real Quests; fail closed.
  if not exists (select 1 from public.onboarding_checkpoints where user_id=actor and status='completed')
     or coalesce(public.get_guardian_authorization_state()->>'status','') not in ('not_required','granted','parent_declared') then
    raise exception 'PROJECT_ACCESS_DENIED' using errcode = 'P0001';
  end if;
  perform id from public.profiles where id=actor for update;
  select attempt.* into source_attempt
    from public.real_build_attempts attempt
    where attempt.id=source_attempt_id_input and attempt.user_id=actor and attempt.status='recorded'
    for update;
  if source_attempt.id is null then
    raise exception 'PROJECT_COMPLETED_QUEST_REQUIRED' using errcode = 'P0001';
  end if;
  if source_attempt.recorded_at is null
    or length(btrim(coalesce(source_attempt.draft->>'evidence',''))) < 20
    or length(btrim(coalesce(source_attempt.draft->>'reflection',''))) < 10
    or length(btrim(coalesce(source_attempt.draft->>'nextChange',''))) < 10
    or coalesce(source_attempt.draft->>'outcome','') not in ('worked','partly','not_yet') then
    raise exception 'PROJECT_PROOF_REQUIRED' using errcode = 'P0001';
  end if;
  select id into existing_id from public.builder_projects where source_real_build_id=source_attempt.id and user_id=actor;
  if existing_id is not null then return existing_id; end if;
  if exists (select 1 from public.builder_projects where user_id=actor and status='active') then
    raise exception 'PROJECT_ALREADY_ACTIVE' using errcode = 'P0001';
  end if;

  if target_date_input < current_date
    or target_date_input > current_date + 365 then
    raise exception 'PROJECT_TARGET_DATE_INVALID' using errcode = 'P0001';
  end if;

  if jsonb_typeof(milestones_input) <> 'array'
    or jsonb_array_length(milestones_input) <> 3 then
    raise exception 'PROJECT_MILESTONES_INVALID' using errcode = 'P0001';
  end if;

  insert into public.builder_projects (
    user_id,
    source_real_build_id,
    title,
    problem_statement,
    people_served,
    desired_outcome,
    smallest_useful_version,
    success_signal,
    target_date
  )
  values (
    actor,
    source_attempt.id,
    trim(title_input),
    trim(problem_statement_input),
    trim(people_served_input),
    trim(desired_outcome_input),
    trim(smallest_useful_version_input),
    trim(success_signal_input),
    target_date_input
  )
  returning id into project_id;

  for milestone_item in
    select value from jsonb_array_elements(milestones_input)
  loop
    if (milestone_item ->> 'sequence_order')::integer <> expected_order
      or char_length(trim(coalesce(milestone_item ->> 'title', ''))) not between 3 and 100
      or char_length(trim(coalesce(milestone_item ->> 'intended_outcome', ''))) not between 10 and 500
      or char_length(trim(coalesce(milestone_item ->> 'completion_signal', ''))) not between 10 and 400 then
      raise exception 'PROJECT_MILESTONES_INVALID' using errcode = 'P0001';
    end if;

    insert into public.builder_project_milestones (
      user_id,
      project_id,
      title,
      intended_outcome,
      completion_signal,
      sequence_order,
      status
    )
    values (
      actor,
      project_id,
      trim(milestone_item ->> 'title'),
      trim(milestone_item ->> 'intended_outcome'),
      trim(milestone_item ->> 'completion_signal'),
      expected_order,
      case
        when expected_order = 1 then 'available'::public.builder_project_milestone_status
        else 'locked'::public.builder_project_milestone_status
      end
    );

    expected_order := expected_order + 1;
  end loop;

  insert into public.identity_audit_events (
    user_id,
    operation,
    result,
    metadata
  )
  values (
    actor,
    'builder_project_created',
    'success',
    jsonb_build_object(
      'project_id', project_id,
      'source_real_build_id', source_attempt.id
    )
  );

  return project_id;
exception
  when unique_violation then
    raise exception 'PROJECT_ALREADY_ACTIVE' using errcode = 'P0001';
  when check_violation then
    raise exception 'PROJECT_INPUT_INVALID' using errcode = 'P0001';
end
$$;


revoke all on function public.create_real_quest_builder_project(uuid,text,text,text,text,text,text,date,jsonb) from public, anon;
grant execute on function public.create_real_quest_builder_project(uuid,text,text,text,text,text,text,date,jsonb) to authenticated;

-- A private-learning approval can be withdrawn after the Project was created.
-- Enforce it on new-source milestone updates too, including direct RPC use.
create or replace function public.check_real_quest_project_update_access() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if exists (select 1 from public.builder_projects where id=new.project_id and source_real_build_id is not null)
    and (auth.uid() is distinct from new.user_id
      or not exists (select 1 from public.onboarding_checkpoints where user_id=new.user_id and status='completed')
      or coalesce(public.get_guardian_authorization_state()->>'status','') not in ('not_required','granted','parent_declared')) then
    raise exception 'PROJECT_ACCESS_DENIED' using errcode='P0001';
  end if;
  return new;
end
$$;
revoke all on function public.check_real_quest_project_update_access() from public, anon, authenticated;
create trigger real_quest_project_update_access before insert on public.builder_project_updates
  for each row execute function public.check_real_quest_project_update_access();
