import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";

test("recognition requires an owned adult clip and reviewer, without changing participant access", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create schema builder_feed_private;
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.sub',true),'')::uuid$$;
      create table public.profiles(id uuid primary key, adult boolean not null, operator boolean not null default false, participant boolean not null default false);
      create table public.builder_blocks(blocker uuid, blocked uuid);
      create table builder_feed_private.posts(id uuid primary key, author_id uuid references public.profiles(id) on delete cascade, title text, handle text, removed boolean default false);
      create table builder_feed_private.reports(post uuid,reporter uuid);
      create function builder_feed_private.eligible(actor uuid) returns boolean language sql as $$select exists(select 1 from public.profiles where id=actor and adult)$$;
      create function builder_feed_private.can_see(viewer uuid,author uuid) returns boolean language sql as $$select builder_feed_private.eligible(viewer) and builder_feed_private.eligible(author)
        and not exists(select 1 from public.builder_blocks where (blocker=viewer and blocked=author) or (blocker=author and blocked=viewer))$$;
      create function builder_feed_private.student_gallery_operator_allowed(actor uuid) returns boolean language sql as $$select exists(select 1 from public.profiles where id=actor and adult and operator)$$;
    `);
    await db.exec(
      await readFile(
        "supabase/migrations/20261213184000_adult_builder_build_check.sql",
        "utf8",
      ),
    );
    const ids = (n: number) =>
      "11111111-1111-4111-8111-" + String(n).padStart(12, "0");
    const [maker, viewer, reviewer, minor, clip, otherClip] = [
      1, 2, 3, 4, 5, 6,
    ].map(ids);
    await db.query(
      "insert into public.profiles(id,adult,operator) values ($1,true,false),($2,true,false),($3,true,true),($4,false,false)",
      [maker, viewer, reviewer, minor],
    );
    await db.query(
      "insert into builder_feed_private.posts(id,author_id,title,handle) values ($1,$2,'A better bag','maker'),($3,$4,'Another clip','viewer')",
      [clip, maker, otherClip, viewer],
    );
    const as = async (user: string, role = "authenticated") => {
      await db.exec("reset role");
      await db.query("select set_config('request.sub',$1,false)", [user]);
      await db.exec("set role " + role);
    };
    const rpc = async (sql: string, args: unknown[] = []) =>
      (
        await db.query<{ result: unknown }>(
          "select " + sql + " as result",
          args,
        )
      ).rows[0].result;
    const status = () =>
      rpc("public.builder_feed_adult_build_check($1)", [maker]);
    const submit = (post: string, withdraw = false) =>
      rpc("public.builder_feed_adult_build_check_submit($1,$2)", [
        post,
        withdraw,
      ]);
    const queue = () =>
      rpc("public.builder_feed_adult_build_check_queue(false,0)");
    const decide = (checked: boolean) =>
      rpc("public.builder_feed_adult_build_check_decide($1,$2,'approve',$3)", [
        maker,
        clip,
        checked,
      ]);

    await as(minor);
    expect(await submit(clip)).toBe(false);
    expect(await status()).toBeNull();
    await as(maker);
    expect(await submit(otherClip)).toBe(false);
    expect(await submit(clip)).toBe(true);
    expect(await submit(clip)).toBe(false);
    expect(await status()).toBe("pending");
    expect(await decide(true)).toBe(false);
    await as(viewer);
    expect(await queue()).toBeNull();
    expect(await status()).toBeNull();
    await as(reviewer);
    expect(await queue()).toMatchObject([
      { builder: maker, post: clip, title: "A better bag" },
    ]);
    expect(await decide(false)).toBe(false);
    expect(await decide(true)).toBe(true);
    await as(viewer);
    expect(await status()).toBe("approved");
    await as(minor);
    expect(await status()).toBeNull();
    await as("", "anon");
    await expect(status()).rejects.toThrow();
    await db.exec("reset role");
    const { rows } = await db.query<{ participant: boolean }>(
      "select participant from public.profiles where id=$1",
      [maker],
    );
    expect(rows[0].participant).toBe(false);
    await db.query("insert into public.builder_blocks values ($1,$2)", [
      maker,
      viewer,
    ]);
    await as(viewer);
    expect(await status()).toBeNull();
    await db.exec("reset role; delete from public.builder_blocks");
    await db.query(
      "update builder_feed_private.posts set removed=true where id=$1",
      [clip],
    );
    await as(viewer);
    expect(await status()).toBeNull();
    await as(maker);
    expect(await status()).toBe("ready");
    expect(await submit(clip, true)).toBe(true);
  } finally {
    await db.close();
  }
}, 30_000);
