import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const migration = (name: string) =>
  readFileSync(`supabase/migrations/${name}.sql`, "utf8");
const owner = "10000000-0000-4000-8000-000000000001";
const other = "20000000-0000-4000-8000-000000000002";
const template = "30000000-0000-4000-8000-000000000003";
const recorded = "40000000-0000-4000-8000-000000000004";
const unfinished = "50000000-0000-4000-8000-000000000005";
const second = "60000000-0000-4000-8000-000000000006";
const milestonePlan = [1, 2, 3].map((number) => ({
  sequence_order: number,
  title: `Action ${number}`,
  intended_outcome: "A useful version is used in a real setting.",
  completion_signal: "Record actual feedback and next change.",
}));
const draft = JSON.stringify({
  evidence: "I tested the useful version in our normal routine.",
  reflection: "The first version was hard to understand.",
  nextChange: "Try a more visible cue for the next test.",
  link: "",
  outcome: "not_yet",
});

it("reuses the existing Project engine with owner-scoped recorded attempt proof and private learning gates", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create schema auth; create schema storage; create role anon; create role authenticated; create role service_role bypassrls;
      create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
      create table public.account_deletion_jobs(request_id uuid,state text,phase text,lease_token uuid,lease_until timestamptz,target_user_id uuid,updated_at timestamptz,completed_at timestamptz);
      create table public.profiles(id uuid primary key references auth.users(id) on delete cascade);
      create table public.onboarding_checkpoints(user_id uuid primary key,status text);
      create table public.user_missions(id uuid primary key);
      create table public.user_journeys(id uuid primary key,user_id uuid,mission_id uuid);
      create table public.user_quests(id uuid primary key,user_id uuid,journey_id uuid,status text);
      create table public.quest_evidence(quest_id uuid,user_id uuid);
      create table public.quest_reflections(quest_id uuid,user_id uuid);
      create table public.identity_audit_events(user_id uuid,operation text,result text,metadata jsonb);
      create function public.get_guardian_authorization_state() returns jsonb language sql stable as $$select jsonb_build_object('status',current_setting('test.guardian',true))$$;
    `);
    await db.exec(migration("202608040018_stage_8_builder_project_mvp"));
    await db.exec(migration("20261030080345_simple_real_world_builds"));
    await db.exec(migration("20261223180000_real_quest_project_bridge"));
    await db.exec(`insert into auth.users values ('${owner}'),('${other}'); insert into profiles values ('${owner}'),('${other}');
      insert into onboarding_checkpoints values ('${owner}','completed'),('${other}','completed');
      insert into real_build_templates(id,topic,minutes,challenge) values ('${template}','open',15,'{}');
      insert into real_build_attempts(id,user_id,template_id,topic,minutes,challenge,status,recorded_at,draft) values ('${recorded}','${owner}','${template}','open',15,'{}','recorded',now(),'${draft}'),('${second}','${owner}','${template}','open',15,'{}','recorded',now(),'${draft}');
      insert into real_build_attempts(id,user_id,template_id,topic,minutes,challenge) values ('${unfinished}','${owner}','${template}','open',15,'{}');`);
    const create = (id: string) =>
      db.query<{ id: string }>(
        `select public.create_real_quest_builder_project($1,'A useful cue','People cannot find the shared supplies reliably','Familiar people who choose to help','A useful cue that helps people find supplies','A reusable marker made from permissioned items','Two willing users find the supplies',current_date+7,$2::jsonb) as id`,
        [id, JSON.stringify(milestonePlan)],
      );
    await db.exec("set role anon;");
    await expect(create(recorded)).rejects.toThrow(/permission denied/);
    await db.exec(
      `reset role;set role authenticated; select set_config('request.jwt.claim.sub','${other}',false); select set_config('test.guardian','not_required',false)`,
    );
    await expect(create(recorded)).rejects.toThrow(
      /PROJECT_COMPLETED_QUEST_REQUIRED/,
    );
    await db.exec(
      `select set_config('request.jwt.claim.sub','${owner}',false); select set_config('test.guardian','pending',false)`,
    );
    await expect(create(recorded)).rejects.toThrow(/PROJECT_ACCESS_DENIED/);
    await db.exec("select set_config('test.guardian','parent_declared',false)");
    await expect(create(unfinished)).rejects.toThrow(
      /PROJECT_COMPLETED_QUEST_REQUIRED/,
    );
    const id = (await create(recorded)).rows[0].id;
    expect((await create(recorded)).rows[0].id).toBe(id);
    await expect(create(second)).rejects.toThrow(/PROJECT_ALREADY_ACTIVE/);
    const row = (
      await db.query<{
        source_real_build_id: string;
        source_quest_id: null;
        status: string;
      }>(
        "select source_real_build_id,source_quest_id,status from builder_projects",
      )
    ).rows[0];
    expect(row).toEqual({
      source_real_build_id: recorded,
      source_quest_id: null,
      status: "active",
    });
    const milestones = (
      await db.query<{ id: string; status: string }>(
        "select id,status from builder_project_milestones order by sequence_order",
      )
    ).rows;
    expect(milestones.map((m) => m.status)).toEqual([
      "available",
      "locked",
      "locked",
    ]);
    const update = (milestone: string) =>
      db.query(
        `select public.add_stage8_builder_project_update($1,$2,'I tried it in a real routine','A real test was recorded and discussed',null,'Try another useful improvement',true)`,
        [id, milestone],
      );
    await expect(update(milestones[1].id)).rejects.toThrow(
      /PROJECT_MILESTONE_NOT_AVAILABLE/,
    );
    await db.exec("select set_config('test.guardian','pending',false)");
    await expect(update(milestones[0].id)).rejects.toThrow(
      /PROJECT_ACCESS_DENIED/,
    );
    await db.exec("select set_config('test.guardian','parent_declared',false)");
    for (const milestone of milestones) await update(milestone.id);
    expect(
      (await db.query("select status from builder_projects")).rows,
    ).toEqual([{ status: "completed" }]);
    await db.exec(
      `select set_config('request.jwt.claim.sub','${other}',false)`,
    );
    expect(
      (await db.query("select id from builder_projects")).rows,
    ).toHaveLength(0);
    expect(
      (await db.query("select id from builder_project_updates")).rows,
    ).toHaveLength(0);
    // Existing records cannot become source-free, nor mix the types.
    await db.exec("reset role");
    await expect(
      db.exec(
        `update public.builder_projects set source_real_build_id=null where id='${id}'`,
      ),
    ).rejects.toThrow(/check constraint/);
    // The existing HQLS project creation works unchanged with the new source
    // constraint. Keep an unrelated legacy Project to prove erasure scope.
    const mission = "70000000-0000-4000-8000-000000000007";
    const journey = "80000000-0000-4000-8000-000000000008";
    const quest = "90000000-0000-4000-8000-000000000009";
    await db.exec(`insert into user_missions values ('${mission}');
      insert into user_journeys values ('${journey}','${other}','${mission}');
      insert into user_quests values ('${quest}','${other}','${journey}','completed');
      insert into quest_evidence values ('${quest}','${other}');
      insert into quest_reflections values ('${quest}','${other}');
      set role authenticated;`);
    const legacyId = (
      await db.query<{ id: string }>(
        `select public.create_stage8_builder_project($1,'Legacy project','A specific legacy problem to work on','Willing familiar people','Deliver a working solution','A reversible useful first version','Observe the real outcome',current_date+7,$2::jsonb) as id`,
        [quest, JSON.stringify(milestonePlan)],
      )
    ).rows[0].id;
    await db.exec(`reset role; create table public.builder_collaborations (
      id uuid primary key default gen_random_uuid(),
      project_id uuid not null references public.builder_projects(id) on delete restrict,
      owner_id uuid not null references public.profiles(id) on delete cascade,
      collaborator_id uuid not null references public.profiles(id) on delete cascade);
      insert into public.builder_collaborations(project_id,owner_id,collaborator_id) values ('${id}','${owner}','${other}');`);
    await expect(
      db.exec(`delete from real_build_attempts where id='${recorded}'`),
    ).rejects.toThrow(/foreign key constraint/);
    // The production erasure routine uses a single data-modifying CTE for
    // identity-owned relations, including both collaboration roles and Projects.
    await db.exec(`with collaboration_delete as (
      delete from public.builder_collaborations where owner_id='${owner}' or collaborator_id='${owner}' returning 1
    ), milestone_delete as (
      delete from public.builder_project_milestones where user_id='${owner}' returning 1
    ), update_delete as (
      delete from public.builder_project_updates where user_id='${owner}' returning 1
    ), project_delete as (
      delete from public.builder_projects where user_id='${owner}' returning 1
    ), attempt_delete as (
      delete from public.real_build_attempts where user_id='${owner}' returning 1
    ) select 1;`);
    expect((await db.query("select id from builder_projects")).rows).toEqual([
      { id: legacyId },
    ]);
    expect(
      (await db.query("select id from real_build_attempts")).rows,
    ).toHaveLength(0);
    expect(
      (await db.query("select id from builder_collaborations")).rows,
    ).toHaveLength(0);
  } finally {
    await db.close();
  }
}, 30000);
