import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

const origin = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
assert.ok(["localhost", "127.0.0.1"].includes(origin.hostname));
assert.equal(process.env.E2E_BUILDER_ISOLATED_CONFIRMED, "yes");
assert.ok(process.env.GITHUB_ENV);
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(
  origin.href,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  options,
);
const sql = (query) =>
  execFileSync("npx", ["supabase", "db", "query", "--local", query], {
    stdio: ["ignore", "ignore", "inherit"],
    timeout: 25_000,
  });
async function account(age, tag, setupComplete = true) {
  const email = `student-browser-${randomUUID()}@example.test`;
  const password = `Fixture-${randomUUID()}!`;
  const r = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  const id = r.data.user?.id;
  assert.ok(!r.error && id);
  assert.match(id, /^[0-9a-f-]{36}$/);
  const handle = `project_${id.slice(0, 8)}`;
  if (setupComplete) {
    sql(
      `update public.profiles set age_band='${age}', username='${handle}', safeguarding_review_required=false, onboarding_status='stage_3_ready' where id='${id}'`,
    );
    sql(
      `update public.onboarding_checkpoints set current_step='completed',status='completed',resume_path='/app',completed_at=now() where user_id='${id}'`,
    );
  }
  if (tag) {
    console.log(`::add-mask::${password}`);
    await appendFile(
      process.env.GITHUB_ENV,
      `E2E_STUDENT_${tag}_EMAIL=${email}\nE2E_STUDENT_${tag}_PASSWORD=${password}\nE2E_STUDENT_${tag}_HANDLE=${handle}\n`,
    );
  }
  const client = createClient(
    origin.href,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    options,
  );
  assert.equal(
    (await client.auth.signInWithPassword({ email, password })).error,
    null,
  );
  return { id, client };
}

await account("16_17", "FRESH", false);
const operator = await account("25_plus", "OPERATOR");
await account("16_17", "AUTHOR");
const reader = await account("16_17", "READER");
const guardianB = await account("25_plus");
sql(
  `insert into builder_feed_private.student_gallery_operators values('${operator.id}',now()+interval '1 hour',null)`,
);
sql(
  "update builder_feed_private.student_project_settings set gallery_intake_open=true, guardian_on_device_open=true, drafts_open=true, clips_open=true, gallery_open=true where singleton",
);
for (const [child, guardian] of [[reader, guardianB]]) {
  const link = randomUUID();
  const code = randomUUID().replaceAll("-", "").slice(0, 16).toUpperCase();
  sql(
    `insert into public.guardian_authorization_requests(id,minor_user_id,guardian_user_id,request_code,status,guardian_relationship,granted_at) values('${link}','${child.id}','${guardian.id}','${code}','granted','parent',now())`,
  );
  const request = await guardian.client.rpc(
    "builder_feed_student_gallery_guardian_request",
    {
      p_link: link,
      p_action: "request",
      p_notice: "student-feed-participants-handle-v2",
    },
  );
  assert.equal(request.error, null);
  assert.equal(request.data, true);
  const grant = await operator.client.rpc(
    "builder_feed_student_gallery_operator_decide",
    {
      p_kind: "guardian",
      p_request: link,
      p_choice: "approve",
      p_days: 90,
      p_verified: true,
    },
  );
  assert.equal(grant.error, null);
  assert.equal(grant.data, true);
}

// Verify exactly the existing, narrow consent-review permission; do not grant
// general platform administration or feed membership to make this test pass.
const permission = await operator.client.rpc(
  "builder_feed_student_gallery_can_operate",
);
assert.equal(permission.error, null);
assert.equal(permission.data, true);
const indicators = await operator.client.rpc("builder_feed_review_indicators");
assert.equal(indicators.error, null);
assert.equal(typeof indicators.data?.consent, "boolean");
console.log("Consent-only review fixture permission confirmed.");
