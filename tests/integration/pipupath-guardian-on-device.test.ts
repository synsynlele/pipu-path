import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";

test("named guardian requests remain private and cannot unlock posting before verified KAEC approval", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
create role anon; create role authenticated; create role service_role; create schema auth;
create schema storage; create schema builder_feed_private;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.id',true),'')::uuid$$;
create table auth.users(id uuid primary key,email_confirmed_at timestamptz,deleted_at timestamptz,banned_until timestamptz);
create table public.profiles(id uuid primary key,age_band text,is_minor boolean generated always as (age_band in ('under_13','13_15','16_17')) stored,account_status text,deleted_at timestamptz,safeguarding_review_required bool,username text);
create table public.onboarding_checkpoints(user_id uuid,status text);
create table public.guardian_authorization_requests(id uuid primary key,minor_user_id uuid,guardian_user_id uuid,status text,granted_at timestamptz,revoked_at timestamptz,guardian_relationship text);
create table public.builder_blocks(blocker_id uuid,blocked_id uuid);
create table builder_feed_private.moderators(user_id uuid);
create function public.builder_feed_can_review() returns boolean language sql stable security definer as $$select exists(select 1 from builder_feed_private.moderators where user_id=auth.uid())$$;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit integer,allowed_mime_types text[]);
create table storage.objects(bucket_id text,name text,primary key(bucket_id,name));
alter table storage.objects enable row level security;
grant usage on schema storage to authenticated;
grant select,insert on storage.objects to authenticated;
`);
    for (const migration of [
      "20261213105718_student_project_drafts_builder_feed",
      "20261213110158_student_private_clips_builder_feed",
      "20261213111931_student_project_gallery_builder_feed",
      "20261213113327_student_gallery_operator_builder_feed",
      "20261213125000_student_quick_clip_builder_feed",
      "20261213174000_student_guardian_on_device_review",
    ])
      await db.exec(
        await readFile(`supabase/migrations/${migration}.sql`, "utf8"),
      );

    const id = (n: number) =>
      "11111111-1111-4111-8111-" + String(n).padStart(12, "0");
    const [student, other, operator, wrongSchool, young] = [1, 2, 3, 4, 5].map(
      id,
    );
    for (const [actor, age, handle] of [
      [student, "16_17", "maker_one"],
      [other, "16_17", "maker_two"],
      [operator, "25_plus", "reviewer"],
      [wrongSchool, "25_plus", "other_review"],
      [young, "under_13", "young_fixture"],
    ]) {
      await db.query("insert into auth.users values ($1,now(),null,null)", [
        actor,
      ]);
      await db.query(
        "insert into public.profiles(id,age_band,account_status,safeguarding_review_required,username) values ($1,$2,'active',false,$3)",
        [actor, age, handle],
      );
      await db.query(
        "insert into public.onboarding_checkpoints values($1,'completed')",
        [actor],
      );
    }
    const as = async (actor: string, role = "authenticated") => {
      await db.exec("reset role");
      await db.query("select set_config('request.id',$1,false)", [actor]);
      await db.exec("set role " + role);
    };
    const rpc = async (q: string, params: unknown[] = []) =>
      (
        await db.query<{ result: unknown }>(
          "select " + q + " as result",
          params,
        )
      ).rows[0].result;
    const submit = (name = "Ada Example") =>
      rpc(
        "public.builder_feed_on_device_guardian_request($1,'guardian-on-device-student-feed-v1',false)",
        [name],
      );
    const queue = () => rpc("public.builder_feed_on_device_guardian_queue()");
    const review = (request: string, choice: string, verified: boolean) =>
      rpc("public.builder_feed_on_device_guardian_review($1,$2,$3)", [
        request,
        choice,
        verified,
      ]);
    const begin = () =>
      rpc("public.builder_feed_student_clip_begin_post($1)", [id(99)]);
    await db.exec(
      "update builder_feed_private.student_project_settings set drafts_open=true,clips_open=true,gallery_open=true",
    );
    await db.query(
      "insert into builder_feed_private.student_gallery_operators values($1,now()+interval '1 day',null)",
      [operator],
    );
    await as(student);
    expect(await submit()).toBe(false);
    await db.exec(
      "reset role; update builder_feed_private.student_project_settings set guardian_on_device_open=true",
    );
    await as(young);
    expect(await submit()).toBe(false);
    await as(student);
    expect(await submit("12")).toBe(false);
    expect(await submit("name@example.org")).toBe(false);
    expect(await submit()).toBe(true);
    expect(await submit("Changed Name")).toBe(false);
    expect(await rpc("public.builder_feed_on_device_guardian_status()")).toBe(
      "pending",
    );
    expect(await begin()).toBeNull();
    expect(await queue()).toBeNull();
    await as(other);
    expect(await rpc("public.builder_feed_student_gallery_list(0)")).toBeNull();
    expect(await queue()).toBeNull();
    await as(operator);
    const rows = (await queue()) as Array<{
      request_id: string;
      pending_name: string;
    }>;
    expect(rows[0].pending_name).toBe("Ada Example");
    await as(wrongSchool);
    expect(await review(rows[0].request_id, "approve", true)).toBe(false);
    await as(operator);
    expect(await review(rows[0].request_id, "approve", false)).toBe(false);
    expect(await review(rows[0].request_id, "approve", true)).toBe(true);
    expect(await queue()).toEqual([]);
    const approved = (await rpc(
      "public.builder_feed_on_device_guardian_queue(0,true)",
    )) as Array<{ pending_name: null }>;
    expect(approved[0].pending_name).toBeNull();
    await as(student);
    expect(await begin()).toBe(student + "/" + id(99));
    await as(operator);
    expect(await review(rows[0].request_id, "revoke", false)).toBe(true);
    await as(student);
    expect(await begin()).toBeNull();
    expect(
      await rpc("public.builder_feed_student_clip_storage_insert($1)", [
        student + "/" + id(99),
      ]),
    ).toBe(false);
    await db.exec("reset role");
    await db.query(
      "update builder_feed_private.student_guardian_on_device set status='pending',pending_name='Expired Example',acknowledged_at=now()-interval '15 days' where student=$1",
      [student],
    );
    await db.exec(
      "select builder_feed_private.expire_student_guardian_on_device_names()",
    );
    expect(
      (
        await db.query(
          "select status,pending_name from builder_feed_private.student_guardian_on_device where student=$1",
          [student],
        )
      ).rows,
    ).toEqual([{ status: "declined", pending_name: null }]);
  } finally {
    await db.close();
  }
}, 25_000);
