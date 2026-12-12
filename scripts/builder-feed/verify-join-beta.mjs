import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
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
async function syntheticAccount(age, flagged = false) {
  const email = `join-${randomUUID()}@example.test`;
  const password = `Feed-${randomUUID()}!`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  const id = data.user?.id;
  assert.ok(!error && id && /^[a-f0-9-]{36}$/.test(id));
  sql(
    `update public.profiles set age_band='${age}', username='join_${id.slice(0, 8)}', onboarding_status='stage_3_ready', safeguarding_review_required=${flagged} where id='${id}'`,
  );
  sql(
    `update public.onboarding_checkpoints set current_step='completed',status='completed',resume_path='/app',completed_at=now() where user_id='${id}'`,
  );
  const client = createClient(url.href, key, options);
  assert.equal(
    (await client.auth.signInWithPassword({ email, password })).error,
    null,
  );
  return client;
}
async function rpc(client, action, data = {}) {
  const response = await client.rpc(action, data);
  assert.ok(!response.error, `Failed isolated beta RPC: ${action}`);
  return response.data;
}

const adult = await syntheticAccount("25_plus");
const teen = await syntheticAccount("16_17");
const flagged = await syntheticAccount("25_plus", true);
const anonymous = createClient(url.href, key, options);
const terms = { p_terms_version: "feed-beta-1" };
assert.ok((await anonymous.rpc("builder_feed_join_beta", terms)).error);
assert.equal(await rpc(adult, "builder_feed_beta_available"), false);
assert.equal(await rpc(adult, "builder_feed_join_beta", terms), false);
assert.equal(await rpc(adult, "builder_feed_me"), false);
try {
  sql("update builder_feed_private.beta_settings set enrollment_open=true");
  assert.equal(await rpc(teen, "builder_feed_beta_available"), false);
  assert.equal(await rpc(teen, "builder_feed_join_beta", terms), false);
  assert.equal(await rpc(flagged, "builder_feed_join_beta", terms), false);
  assert.equal(await rpc(adult, "builder_feed_beta_available"), true);
  assert.equal(
    await rpc(adult, "builder_feed_join_beta", { p_terms_version: "old" }),
    false,
  );
  assert.equal(await rpc(adult, "builder_feed_join_beta", terms), true);
  assert.equal(await rpc(adult, "builder_feed_join_beta", terms), true);
  assert.equal(await rpc(adult, "builder_feed_me"), true);
} finally {
  sql("update builder_feed_private.beta_settings set enrollment_open=false");
}
assert.equal(await rpc(adult, "builder_feed_me"), false);
assert.equal(await rpc(adult, "builder_feed_beta_available"), false);
console.log(
  "API check: signed-in, opt-in beta enrollment and rollback passed; unsupported accounts failed closed.",
);
