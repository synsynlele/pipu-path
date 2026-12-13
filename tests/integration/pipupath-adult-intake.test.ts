import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";

test("adult-only intake protects the database and preserves older accounts", async () => {
  const db = new PGlite();
  const older = "11111111-1111-4111-8111-111111111111";
  const email = "22222222-2222-4222-8222-222222222222";
  const google = "33333333-3333-4333-8333-333333333333";
  const legacy = "44444444-4444-4444-8444-444444444444";
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create schema builder_feed_private;
      create function auth.uid() returns uuid language sql stable as
        $$select nullif(current_setting('request.sub', true), '')::uuid$$;
      create table auth.users (id uuid primary key, created_at timestamptz);
      create type public.age_band as enum ('unknown','under_13','13_15','16_17','18_24','25_plus');
      create table public.profiles (id uuid primary key, age_band public.age_band not null);
      grant select, insert, update on public.profiles to authenticated;
      insert into auth.users values ('${older}','2026-12-12'),('${legacy}','2026-12-12'),
        ('${email}','2026-12-13'),('${google}','2026-12-14');
      insert into public.profiles values ('${older}','16_17'),('${legacy}','unknown'),
        ('${email}','unknown');
    `);
    await db.exec(
      await readFile(
        "supabase/migrations/20261213203000_adult_only_new_intake.sql",
        "utf8",
      ),
    );
    const as = async (id: string) => {
      await db.exec("reset role");
      await db.query("select set_config('request.sub',$1,false)", [id]);
      await db.exec("set role authenticated");
    };
    const policy = async () =>
      (
        await db.query<{ applies: boolean }>(
          "select public.pipupath_adult_intake_applies() as applies",
        )
      ).rows[0].applies;

    await as(email);
    expect(await policy()).toBe(false);
    await db.exec("reset role");
    await db.exec(
      "update builder_feed_private.adult_intake_settings set cutoff='2026-12-13' where singleton",
    );
    await as(email);
    expect(await policy()).toBe(true);
    await expect(
      db.query("update public.profiles set age_band='16_17' where id=$1", [
        email,
      ]),
    ).rejects.toThrow("PIPUPATH_ADULT_INTAKE_REQUIRED");
    await db.query("update public.profiles set age_band='18_24' where id=$1", [
      email,
    ]);

    await as(google);
    expect(await policy()).toBe(true);
    await expect(
      db.query("insert into public.profiles values ($1,'13_15')", [google]),
    ).rejects.toThrow("PIPUPATH_ADULT_INTAKE_REQUIRED");
    await db.query("insert into public.profiles values ($1,'25_plus')", [
      google,
    ]);

    await as(legacy);
    expect(await policy()).toBe(false);
    await db.query("update public.profiles set age_band='13_15' where id=$1", [
      legacy,
    ]);
    await as(older);
    expect(await policy()).toBe(false);
    expect(
      (
        await db.query("select age_band from public.profiles where id=$1", [
          older,
        ])
      ).rows,
    ).toEqual([{ age_band: "16_17" }]);
    await db.exec("reset role; set role anon");
    await expect(policy()).rejects.toThrow("permission denied");
  } finally {
    await db.close();
  }
});
