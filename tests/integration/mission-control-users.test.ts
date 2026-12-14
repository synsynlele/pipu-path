import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { expect, test } from "vitest";

test("Mission Control access changes require an active operator and cannot undo unrelated holds", async () => {
  const db = new PGlite();
  const id = (n: number) =>
    "11111111-1111-4111-8111-" + String(n).padStart(12, "0");
  const [owner, target, ordinary, staff, banned] = [1, 2, 3, 4, 5].map(id);
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create schema private;
      create function auth.uid() returns uuid language sql as $$select current_setting('fixture.user')::uuid$$;
      create type public.account_status as enum ('active','suspended','restricted','deleted');
      create table public.profiles(id uuid primary key, username text, display_name text, account_status public.account_status default 'active', created_at timestamptz default now(), deleted_at timestamptz);
      create table auth.users(id uuid primary key, banned_until timestamptz, updated_at timestamptz, deleted_at timestamptz);
      create table auth.sessions(user_id uuid);
      create table public.platform_admins(user_id uuid, role text, status text);
      create table public.account_deletion_jobs(target_user_id uuid);
      create table public.admin_audit_events(actor_user_id uuid, operation text, result text, target_type text, target_id text);
    `);
    await db.exec(
      await readFile(
        "supabase/migrations/20261214230000_mission_control_users.sql",
        "utf8",
      ),
    );
    for (const actor of [owner, target, ordinary, staff, banned]) {
      await db.query(
        "insert into public.profiles(id,username) values ($1,'maker')",
        [actor],
      );
      await db.query("insert into auth.users(id) values ($1)", [actor]);
    }
    await db.query(
      "insert into public.platform_admins values ($1,'owner','active'),($2,'moderator','active')",
      [owner, staff],
    );
    await db.query("insert into auth.sessions values ($1)", [target]);
    await db.query(
      "update auth.users set banned_until=now()+interval '1 day' where id=$1",
      [banned],
    );

    async function as(actor: string) {
      await db.exec("reset role");
      await db.query("select set_config('fixture.user',$1,false)", [actor]);
      await db.exec("set role authenticated");
    }
    async function change(user: string, action: string) {
      return (
        await db.query(
          "select public.mission_control_change_user($1,$2) as result",
          [user, action],
        )
      ).rows[0];
    }
    await as(ordinary);
    expect(
      (await db.query("select public.mission_control_users() as result"))
        .rows[0],
    ).toEqual({ result: null });
    expect(await change(target, "suspend")).toEqual({ result: false });
    await as(owner);
    expect(await change(owner, "suspend")).toEqual({ result: false });
    expect(await change(staff, "remove")).toEqual({ result: false });
    expect(await change(banned, "reactivate")).toEqual({ result: false });
    expect(await change(target, "suspend")).toEqual({ result: true });
    expect(await change(target, "remove")).toEqual({ result: true });
    const list = await db.query<{
      result: Array<{ id: string; mode: string }>;
    }>("select public.mission_control_users('maker') as result");
    expect(list.rows[0].result.find((row) => row.id === target)?.mode).toBe(
      "remove",
    );
    expect(await change(target, "reactivate")).toEqual({ result: true });
    await db.exec("reset role");
    expect((await db.query("select * from auth.sessions")).rows).toHaveLength(
      0,
    );
    expect(
      (await db.query("select operation from public.admin_audit_events")).rows,
    ).toHaveLength(3);
  } finally {
    await db.close();
  }
});
