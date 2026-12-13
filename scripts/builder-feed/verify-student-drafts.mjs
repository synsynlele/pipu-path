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
  for (const query of statement.split(";").filter((line) => line.trim())) {
    execFileSync("npx", ["supabase", "db", "query", "--local", query], {
      stdio: ["ignore", "ignore", "inherit"],
      timeout: 25_000,
    });
  }
}
async function account(age, minor = false) {
  const email = `draft-${randomUUID()}@example.test`;
  const password = `Draft-${randomUUID()}!`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  const id = data.user?.id;
  assert.ok(!error && id && /^[a-f0-9-]{36}$/.test(id));
  sql(`update public.profiles set age_band='${age}', is_minor=${minor}, safeguarding_review_required=false,
    username='draft_${id.slice(0, 8)}', onboarding_status='stage_3_ready' where id='${id}';
    update public.onboarding_checkpoints set current_step='completed',status='completed',resume_path='/app',completed_at=now() where user_id='${id}';`);
  const client = createClient(url.href, key, options);
  assert.equal(
    (await client.auth.signInWithPassword({ email, password })).error,
    null,
  );
  return { client, id };
}
async function rpc(client, action, params = {}) {
  const r = await client.rpc(action, params);
  assert.ok(
    !r.error,
    `Failed isolated student draft RPC: ${action} ${r.error?.code ?? ""}`,
  );
  return r.data;
}
const guardian = await account("25_plus");
const teen = await account("16_17", true);
const stranger = await account("25_plus");
const nobody = createClient(url.href, key, options);
const link = randomUUID();
const code = randomUUID().replaceAll("-", "").slice(0, 16).toUpperCase();
sql(`insert into public.guardian_authorization_requests(id,minor_user_id,guardian_user_id,request_code,status,guardian_relationship,granted_at)
  values('${link}','${teen.id}','${guardian.id}','${code}','granted','parent',now())`);
const request = {
  p_link: link,
  p_action: "request",
  p_notice: "student-private-drafts-v1",
};
const story = {
  p_title: "Paper bridge",
  p_tried: "Folded strips",
  p_changed: "Added two supports",
};
assert.ok((await nobody.rpc("builder_feed_student_mine")).error);
assert.equal(
  await rpc(guardian.client, "builder_feed_student_guardian_request", request),
  false,
);
assert.equal(await rpc(teen.client, "builder_feed_student_save", story), false);
try {
  sql(
    "update builder_feed_private.student_project_settings set intake_open=true,drafts_open=true",
  );
  assert.equal(
    await rpc(
      stranger.client,
      "builder_feed_student_guardian_request",
      request,
    ),
    false,
  );
  assert.equal(
    await rpc(guardian.client, "builder_feed_student_guardian_request", {
      ...request,
      p_notice: "reviewed-feed-viewing-v1",
    }),
    false,
  );
  assert.equal(
    await rpc(
      guardian.client,
      "builder_feed_student_guardian_request",
      request,
    ),
    true,
  );
  assert.equal(
    (await rpc(guardian.client, "builder_feed_student_guardian_state"))
      .requests[0].state,
    "pending",
  );
  assert.equal(
    (await rpc(stranger.client, "builder_feed_student_guardian_state")).requests
      .length,
    0,
  );
  assert.equal(
    await rpc(teen.client, "builder_feed_student_save", story),
    false,
  );
  sql(
    `update builder_feed_private.student_project_permissions set verified_at=now(),expires_at=now()+interval '1 day',review_receipt=gen_random_uuid() where guardian_link='${link}'`,
  );
  assert.equal(
    await rpc(teen.client, "builder_feed_student_save", story),
    true,
  );
  const mine = await rpc(teen.client, "builder_feed_student_mine");
  assert.equal(mine.allowed, true);
  assert.equal(mine.drafts[0].title, story.p_title);
  assert.equal(
    (
      await rpc(teen.client, "builder_feed_student_mine", {
        p_include_drafts: false,
      })
    ).drafts.length,
    0,
  );
  assert.equal(
    (await rpc(stranger.client, "builder_feed_student_mine")).drafts.length,
    0,
  );
  assert.equal(
    (await rpc(guardian.client, "builder_feed_student_mine")).drafts.length,
    0,
  );
  assert.equal(
    await rpc(stranger.client, "builder_feed_student_remove", {
      p_draft: mine.drafts[0].id,
    }),
    false,
  );
  assert.equal(
    await rpc(guardian.client, "builder_feed_student_guardian_request", {
      p_link: link,
      p_action: "withdraw",
    }),
    true,
  );
  const revoked = await rpc(teen.client, "builder_feed_student_mine");
  assert.equal(revoked.allowed, false);
  assert.equal(revoked.drafts.length, 0);
  assert.equal(
    await rpc(teen.client, "builder_feed_student_save", story),
    false,
  );
  assert.equal(
    await rpc(teen.client, "builder_feed_student_remove", { p_draft: null }),
    true,
  );
  assert.equal(
    (await rpc(teen.client, "builder_feed_student_mine")).has_saved,
    false,
  );
  assert.equal(
    await rpc(
      guardian.client,
      "builder_feed_student_guardian_request",
      request,
    ),
    true,
  );
  assert.equal(
    (await rpc(guardian.client, "builder_feed_student_guardian_state"))
      .requests[0].state,
    "pending",
  );
  assert.equal(
    await rpc(teen.client, "builder_feed_student_save", story),
    false,
  );
  assert.equal(await rpc(teen.client, "builder_feed_me"), false);
  sql(
    `update builder_feed_private.student_project_permissions set verified_at=now(),expires_at=now()+interval '1 day',review_receipt=gen_random_uuid() where guardian_link='${link}'`,
  );
  assert.equal(
    await rpc(teen.client, "builder_feed_student_save", story),
    true,
  );
  const mediaId = (await rpc(teen.client, "builder_feed_student_mine"))
    .drafts[0].id;
  assert.equal(
    await rpc(teen.client, "builder_feed_student_clip_reserve", {
      p_draft: mediaId,
    }),
    null,
  );
  sql(`update builder_feed_private.student_project_settings set clips_open=true;
    insert into builder_feed_private.student_clip_permissions (guardian_link,notice_version,verified_at,expires_at,review_receipt)
    values('${link}','student-private-project-video-v1',now(),now()+interval '1 day',gen_random_uuid());`);
  assert.equal(
    await rpc(stranger.client, "builder_feed_student_clip_reserve", {
      p_draft: mediaId,
    }),
    null,
  );
  const object = await rpc(teen.client, "builder_feed_student_clip_reserve", {
    p_draft: mediaId,
  });
  assert.equal(object, teen.id + "/" + mediaId);
  const media = Buffer.from(
    await readFile("scripts/builder-feed/synthetic-clip.b64", "utf8"),
    "base64",
  );
  const bucket = "student-project-clips";
  const intruder = await stranger.client.storage
    .from(bucket)
    .upload(object, media, { contentType: "video/webm", upsert: false });
  assert.ok(intruder.error);
  assert.equal(
    (
      await teen.client.storage
        .from(bucket)
        .upload(object, media, { contentType: "video/webm", upsert: false })
    ).error,
    null,
  );
  assert.ok(
    (await teen.client.storage.from(bucket).createSignedUrl(object, 60)).error,
  );
  assert.equal(
    await rpc(teen.client, "builder_feed_student_clip_preview", {
      p_draft: mediaId,
    }),
    object,
  );
  assert.equal(
    await rpc(stranger.client, "builder_feed_student_clip_preview", {
      p_draft: mediaId,
    }),
    null,
  );
  assert.equal(
    await rpc(guardian.client, "builder_feed_student_clip_preview", {
      p_draft: mediaId,
    }),
    null,
  );
  assert.ok(
    (
      await nobody.rpc("builder_feed_student_clip_preview", {
        p_draft: mediaId,
      })
    ).error,
  );
  assert.equal(
    await rpc(teen.client, "builder_feed_student_remove", { p_draft: mediaId }),
    false,
  );
  assert.equal(
    await rpc(guardian.client, "builder_feed_student_guardian_request", {
      p_link: link,
      p_action: "withdraw",
    }),
    true,
  );
  assert.equal(
    await rpc(teen.client, "builder_feed_student_clip_preview", {
      p_draft: mediaId,
    }),
    null,
  );
  assert.deepEqual(
    await rpc(teen.client, "builder_feed_student_clip_begin_remove", {
      p_draft: mediaId,
    }),
    [object],
  );
  assert.ok(
    (
      await teen.client.rpc("builder_feed_student_clip_finalize_remove", {
        p_draft: mediaId,
        p_owner: teen.id,
      })
    ).error,
  );
  assert.equal(
    await rpc(admin, "builder_feed_student_clip_finalize_remove", {
      p_draft: mediaId,
      p_owner: teen.id,
    }),
    false,
  );
  assert.equal((await admin.storage.from(bucket).remove([object])).error, null);
  assert.equal(
    await rpc(admin, "builder_feed_student_clip_finalize_remove", {
      p_draft: mediaId,
      p_owner: teen.id,
    }),
    true,
  );
  assert.equal(
    await rpc(teen.client, "builder_feed_student_remove", { p_draft: mediaId }),
    true,
  );
} finally {
  sql(
    "update builder_feed_private.student_project_settings set intake_open=false,drafts_open=false,clips_open=false",
  );
}
console.log(
  "Student private drafts: closed defaults, ownership, verification, withdrawal and deletion passed.",
);
