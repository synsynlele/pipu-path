import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
assert.equal(process.env.E2E_BUILDER_ISOLATED_CONFIRMED, "yes");
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const clip = await readFile(process.env.E2E_BUILDER_CLIP);

async function user(role) {
  const client = createClient(url.href, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.signInWithPassword({
    email: process.env[`E2E_BUILDER_${role}_EMAIL`],
    password: process.env[`E2E_BUILDER_${role}_PASSWORD`],
  });
  assert.ok(!error && data.user, `Could not sign in synthetic ${role}`);
  return { client, userId: data.user.id };
}
async function rpc(client, method, args) {
  const result = await client.rpc(method, args);
  if (result.error)
    throw new Error(`${method}: ${result.error.code} ${result.error.message}`);
  return result.data;
}
const owner = await user("OWNER");
const viewer = await user("VIEWER");
const moderator = await user("MODERATOR");
const post = randomUUID();
const path = `${owner.userId}/${post}`;
const ownerStorage = owner.client.storage.from("builder-clips");
const viewerStorage = viewer.client.storage.from("builder-clips");
assert.equal(
  await rpc(owner.client, "builder_feed_reserve", { p_id: post }),
  true,
);
console.log("API check: upload reservation passed");
const sent = await ownerStorage.upload(path, clip, {
  contentType: "video/webm",
  upsert: false,
});
if (sent.error)
  throw new Error("API check: storage upload: " + sent.error.message);
console.log("API check: real clip uploaded");
assert.equal(
  await rpc(owner.client, "builder_feed_publish", {
    p_id: post,
    p_title: "Synthetic storage check",
    p_caption: "Disposable fixture.",
  }),
  true,
);
const feed = await rpc(viewer.client, "builder_feed_list", {
  p_post: post,
  p_builder: owner.userId,
});
assert.equal(feed.posts[0]?.id, post);
const signed = await viewerStorage.createSignedUrl(path, 60);
assert.ok(
  signed.data?.signedUrl,
  "Second account could not obtain playback URL",
);
const downloaded = await fetch(signed.data.signedUrl, {
  signal: AbortSignal.timeout(10000),
});
assert.ok(downloaded.ok, "Signed playback URL did not return a clip");
assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), clip);
console.log("API check: second account retrieved identical video bytes");
assert.equal(
  await rpc(viewer.client, "builder_feed_action", {
    p_kind: "report",
    p_id: post,
    p_reason: "other",
  }),
  true,
);
const viewPost = { p_post: post, p_builder: owner.userId };
const review = { p_post: post, p_disposition: "remove" };
assert.equal(await rpc(viewer.client, "builder_feed_report_queue"), null);
assert.equal(
  await rpc(viewer.client, "builder_feed_review_report", review),
  false,
);
const reported = await rpc(moderator.client, "builder_feed_report_queue");
assert.ok(reported.some((entry) => entry.id === post));
assert.equal(
  (await rpc(moderator.client, "builder_feed_list", viewPost)).posts[0]?.id,
  post,
);
assert.equal(
  await rpc(moderator.client, "builder_feed_review_report", review),
  true,
);
assert.deepEqual(
  (await rpc(moderator.client, "builder_feed_list", viewPost)).posts,
  [],
);
assert.deepEqual(await rpc(moderator.client, "builder_feed_report_queue"), []);
const afterHide = await moderator.client.storage
  .from("builder-clips")
  .createSignedUrl(path, 60);
assert.ok(afterHide.error && !afterHide.data?.signedUrl);
console.log(
  "API check: only the assigned reviewer could hide the report and new playback was denied",
);
const removed = await ownerStorage.remove([path]);
assert.ok(!removed.error, "Could not clear synthetic clip");
console.log("API check: reporting and removal passed");
