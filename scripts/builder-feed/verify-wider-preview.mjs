import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
assert.equal(process.env.E2E_BUILDER_ISOLATED_CONFIRMED, "yes");
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const admin = createClient(
  url.href,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  options,
);
function sql(statement) {
  execFileSync("npx", ["supabase", "db", "query", "--local", statement], {
    stdio: ["ignore", "ignore", "inherit"],
    timeout: 25_000,
  });
}
async function login(email, password) {
  const client = createClient(url.href, key, options);
  const { data, error } = await client.auth.signInWithPassword({
    email,
    password,
  });
  assert.ok(!error && data.user);
  return [client, data.user.id];
}
async function teen() {
  const email = `preview-${randomUUID()}@example.test`;
  const password = `Feed-${randomUUID()}!`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  const id = data.user?.id;
  assert.ok(!error && id && /^[a-f0-9-]{36}$/.test(id));
  sql(
    `update public.profiles set age_band='13_15', onboarding_status='stage_3_ready', safeguarding_review_required=false, username='ybet_${id.slice(0, 8)}' where id='${id}'`,
  );
  sql(
    `update public.onboarding_checkpoints set current_step='completed',status='completed',resume_path='/app',completed_at=now() where user_id='${id}'`,
  );
  return login(email, password);
}
async function rpc(client, action, data = {}) {
  const response = await client.rpc(action, data);
  assert.ok(!response.error, `Failed isolated preview RPC: ${action}`);
  return response.data;
}
const [viewer, guardianId] = await login(
  process.env.E2E_BUILDER_VIEWER_EMAIL,
  process.env.E2E_BUILDER_VIEWER_PASSWORD,
);
const [moderator] = await login(
  process.env.E2E_BUILDER_MODERATOR_EMAIL,
  process.env.E2E_BUILDER_MODERATOR_PASSWORD,
);
const [youth, youthId] = await teen();
const [withoutGuardian] = await teen();
const anonymous = createClient(url.href, key, options);
const id = randomUUID();
const object = `${id}.webm`;
const bucket = "builder-preview";
const bytes = await readFile(process.env.E2E_BUILDER_CLIP);
const uploaded = await admin.storage
  .from(bucket)
  .upload(object, bytes, { contentType: "video/webm" });
assert.equal(uploaded.error, null);
sql(
  `insert into builder_feed_private.preview_clips(id,object_path,title,reviewed_at,visible) values('${id}','${object}','Reviewed synthetic example',now(),true)`,
);
assert.equal(await rpc(viewer, "builder_feed_preview_list"), null);
assert.ok((await anonymous.rpc("builder_feed_preview_list")).error);
const code = randomUUID().replaceAll("-", "").slice(0, 16).toUpperCase();
sql(
  `insert into public.guardian_authorization_requests(minor_user_id,request_code,status,guardian_user_id,guardian_relationship,policy_version,granted_at) values('${youthId}','${code}','granted','${guardianId}','parent','test-only',now())`,
);
try {
  sql("update builder_feed_private.preview_settings set enabled=true");
  const rows = await rpc(youth, "builder_feed_preview_list");
  assert.deepEqual(
    rows.map((r) => r.id),
    [id],
  );
  assert.ok(!Object.hasOwn(rows[0], "author"));
  assert.equal(await rpc(withoutGuardian, "builder_feed_preview_list"), null);
  assert.equal(await rpc(youth, "builder_feed_me"), false);
  assert.equal(
    await rpc(youth, "builder_feed_reserve", { p_id: randomUUID() }),
    false,
  );
  assert.ok(
    (await youth.storage.from(bucket).createSignedUrl(object, 30)).data
      ?.signedUrl,
  );
  assert.ok(
    (await withoutGuardian.storage.from(bucket).createSignedUrl(object, 30))
      .error,
  );
  assert.ok(
    (await anonymous.storage.from(bucket).createSignedUrl(object, 30)).error,
  );
  for (const choice of ["inspired", "inspired", "report"])
    assert.equal(
      await rpc(youth, "builder_feed_preview_feedback", {
        p_clip: id,
        p_choice: choice,
      }),
      true,
    );
  assert.deepEqual(await rpc(youth, "builder_feed_preview_list"), []);
  assert.equal(
    await rpc(viewer, "builder_feed_preview_hide", { p_clip: id }),
    false,
  );
  const reports = await rpc(moderator, "builder_feed_preview_reports");
  assert.equal(reports[0].inspired, 1);
  assert.equal(reports[0].reports, 1);
  assert.equal(
    await rpc(moderator, "builder_feed_preview_hide", { p_clip: id }),
    true,
  );
  assert.deepEqual(await rpc(viewer, "builder_feed_preview_list"), []);
  assert.ok(
    (await viewer.storage.from(bucket).createSignedUrl(object, 30)).error,
  );
  sql(
    `update public.guardian_authorization_requests set status='revoked',revoked_at=now() where minor_user_id='${youthId}'`,
  );
  assert.equal(await rpc(youth, "builder_feed_preview_list"), null);
} finally {
  sql("update builder_feed_private.preview_settings set enabled=false");
}
console.log(
  "API check: the closed preview shares only reviewed clips; age, sign-in, feedback, hide and withdrawal checks passed.",
);
