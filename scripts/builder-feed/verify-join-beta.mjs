import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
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

const child = await syntheticAccount("under_13");
const {
  data: { user: reviewer },
} = await adult.auth.getUser();
const {
  data: { user: builder },
} = await child.auth.getUser();
assert.ok(reviewer?.id && builder?.id);
sql(
  `insert into builder_feed_private.student_gallery_operators(user_id,expires_at) values ('${reviewer.id}', now()+interval '1 day')`,
);
const request = {
  p_name: "Fixture Guardian",
  p_notice: "shared-feed-guardian-v1",
  p_public: false,
  p_withdraw: false,
};
const postId = randomUUID();
const status = () => rpc(child, "builder_feed_shared_guardian_status");
const canPublishPublic = async () =>
  (await rpc(child, "builder_feed_my_welcome_settings", { p_posts: [] }))
    .can_share;
const reviewInput = async () => {
  const entries = await rpc(adult, "builder_feed_shared_guardian_queue", {
    p_offset: 0,
    p_approved: false,
  });
  const entry = entries.find((item) => item.pending_name === request.p_name);
  assert.ok(entry);
  return { p_request: entry.request_id, p_choice: "approve", p_verified: true };
};

assert.equal(await status(), "ready");
assert.equal(await rpc(child, "builder_feed_me"), false);
assert.equal(
  await rpc(child, "builder_feed_request_shared_guardian", {
    ...request,
    p_notice: "guardian-on-device-student-feed-v1",
  }),
  false,
);
assert.equal(
  await rpc(child, "builder_feed_request_shared_guardian", request),
  true,
);
assert.equal(await status(), "pending");
assert.equal(await rpc(child, "builder_feed_reserve", { p_id: postId }), false);
const decision = await reviewInput();
assert.equal(
  await rpc(child, "builder_feed_review_shared_guardian", decision),
  false,
);
assert.equal(
  await rpc(adult, "builder_feed_review_shared_guardian", {
    ...decision,
    p_verified: false,
  }),
  false,
);
assert.equal(
  await rpc(adult, "builder_feed_review_shared_guardian", decision),
  true,
);
assert.equal(await status(), "approved");
assert.equal(await rpc(child, "builder_feed_me"), true);
assert.equal(await canPublishPublic(), false);
assert.equal(await rpc(child, "builder_feed_reserve", { p_id: postId }), true);

const bytes = await readFile(process.env.E2E_BUILDER_CLIP);
assert.equal(
  (
    await child.storage
      .from("builder-clips")
      .upload(`${builder.id}/${postId}`, bytes, { contentType: "video/webm" })
  ).error,
  null,
);
const post = {
  p_id: postId,
  p_title: "Fixture build",
  p_caption: "A synthetic upload.",
};
assert.equal(
  await rpc(child, "builder_feed_publish_public", {
    ...post,
    p_notice: "welcome-public-v1",
  }),
  false,
);
assert.equal(await rpc(child, "builder_feed_publish", post), true);
assert.equal(
  await rpc(child, "builder_feed_comment_action", {
    p_action: "add",
    p_id: postId,
    p_text: "Fixture shared comment",
  }),
  true,
);
assert.equal(
  await rpc(child, "builder_feed_action", {
    p_kind: "like",
    p_id: postId,
    p_enabled: true,
  }),
  true,
);
assert.equal(
  await rpc(child, "builder_feed_update_profile", {
    p_name: "Fixture builder",
    p_handle: "verified_builder",
    p_photo: false,
    p_bio: "",
  }),
  "saved",
);

assert.equal(
  await rpc(child, "builder_feed_request_shared_guardian", {
    ...request,
    p_withdraw: true,
  }),
  true,
);
assert.equal(await rpc(child, "builder_feed_me"), false);
assert.equal(
  await rpc(child, "builder_feed_request_shared_guardian", {
    ...request,
    p_public: true,
  }),
  true,
);
const publicDecision = await reviewInput();
assert.equal(
  await rpc(adult, "builder_feed_review_shared_guardian", publicDecision),
  true,
);
assert.equal(await canPublishPublic(), true);
assert.equal(
  await rpc(child, "builder_feed_share_welcome", {
    p_post: postId,
    p_share: true,
  }),
  true,
);
assert.equal(
  (await rpc(admin, "builder_feed_welcome_list", { p_post: postId })).length,
  1,
);
assert.equal(
  await rpc(adult, "builder_feed_review_shared_guardian", {
    ...publicDecision,
    p_choice: "revoke",
    p_verified: false,
  }),
  true,
);
assert.equal(await rpc(child, "builder_feed_me"), false);
assert.equal(
  (await rpc(admin, "builder_feed_welcome_list", { p_post: postId })).length,
  0,
);
console.log(
  "API check: verified guardian consent grants the shared Feed, posting, interactions and profile. Public opt-in and withdrawal are enforced.",
);
