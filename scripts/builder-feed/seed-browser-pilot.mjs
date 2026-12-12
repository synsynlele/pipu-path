import { createClient } from "@supabase/supabase-js";
import { writeFile, appendFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";

const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
const admin = createClient(url.href, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const sql = [];
for (const role of ["OWNER", "VIEWER", "MODERATOR", "BETA"]) {
  const email = `feed-${role.toLowerCase()}-${randomUUID()}@example.test`;
  const password = `Feed-${randomUUID()}!`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error || !data.user)
    throw error ?? new Error("Local fixture creation failed");
  const id = data.user.id;
  assert.match(id, /^[a-f0-9-]{36}$/);
  sql.push(
    `update public.profiles set age_band='25_plus', username='feed_${role.toLowerCase()}', onboarding_status='stage_3_ready' where id='${id}';`,
  );
  sql.push(
    `update public.onboarding_checkpoints set current_step='completed',status='completed',resume_path='/app',completed_at=now() where user_id='${id}';`,
  );
  if (role !== "BETA")
    sql.push(`insert into builder_feed_private.members values ('${id}');`);
  if (role === "MODERATOR")
    sql.push(`insert into builder_feed_private.moderators values ('${id}');`);
  console.log(`::add-mask::${password}`);
  await appendFile(
    process.env.GITHUB_ENV,
    `E2E_BUILDER_${role}_EMAIL=${email}\nE2E_BUILDER_${role}_PASSWORD=${password}\n`,
  );
}
await writeFile(process.argv[2], sql.join("\n"), { mode: 0o600 });
