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
async function account(age) {
  const email = `draft-${randomUUID()}@example.test`;
  const password = `Draft-${randomUUID()}!`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  const id = data.user?.id;
  assert.ok(!error && id && /^[a-f0-9-]{36}$/.test(id));
  sql(`update public.profiles set age_band='${age}', safeguarding_review_required=false,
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
const teen = await account("16_17");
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
assert.equal(
  (
    await rpc(teen.client, "builder_feed_student_mine", {
      p_include_drafts: false,
    })
  ).quick_clips_allowed,
  false,
);
assert.equal(
  await rpc(teen.client, "builder_feed_student_clip_begin_post", {
    p_draft: randomUUID(),
  }),
  null,
);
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
  // Observe the real Storage service, not a mocked app 206 response.
  const exactUrl = new URL(
    "/storage/v1/object/authenticated/" +
      [bucket, ...object.split("/")].map(encodeURIComponent).join("/"),
    url,
  );
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const ranged = await fetch(exactUrl, {
    headers: {
      apikey: serviceKey,
      Authorization: "Bearer " + serviceKey,
      Range: "bytes=2-9",
    },
    redirect: "error",
    cache: "no-store",
  });
  assert.equal(
    ranged.status,
    206,
    "Storage must honour single upstream byte ranges",
  );
  assert.equal(
    ranged.headers.get("content-range"),
    `bytes 2-9/${media.length}`,
  );
  assert.equal(ranged.headers.get("content-length"), "8");
  assert.deepEqual(
    Buffer.from(await ranged.arrayBuffer()),
    media.subarray(2, 10),
  );
  const guestRange = await fetch(exactUrl, {
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      Range: "bytes=2-9",
    },
    redirect: "error",
  });
  assert.ok(
    guestRange.status >= 400,
    "The same Storage Range cannot bypass authorization",
  );
  await guestRange.body?.cancel();
  console.log(
    "Storage Range proof: service returned exactly 8 correct bytes; guest denied.",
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
  const receiver = await account("13_15");
  const peerGuardian = await account("25_plus");
  const teacher = await account("25_plus");
  const moderator = await account("25_plus");
  const operator = await account("25_plus");
  const peerLink = randomUUID();
  const anotherCode = randomUUID()
    .replaceAll("-", "")
    .slice(0, 16)
    .toUpperCase();
  sql(`insert into public.guardian_authorization_requests(id,minor_user_id,guardian_user_id,request_code,status,guardian_relationship,granted_at)
    values('${peerLink}','${receiver.id}','${peerGuardian.id}','${anotherCode}','granted','parent',now());
    insert into builder_feed_private.members(user_id) values('${moderator.id}'),('${stranger.id}');
    insert into builder_feed_private.moderators(user_id) values('${moderator.id}');
    insert into builder_feed_private.student_gallery_operators(user_id,expires_at) values('${operator.id}',now()+interval '1 day');`);
  const galleryRequest = (
    account,
    id,
    action = "request",
    version = "student-feed-participants-handle-v2",
  ) =>
    rpc(account.client, "builder_feed_student_gallery_guardian_request", {
      p_link: id,
      p_action: action,
      p_notice: version,
    });
  const participantRequest = (
    account,
    choice = "request",
    notice = "student-feed-adult-participant-v2",
  ) =>
    rpc(account.client, "builder_feed_student_gallery_participant_request", {
      p_action: choice,
      p_notice: notice,
    });
  const participantState = (account) =>
    rpc(account.client, "builder_feed_student_gallery_participant_state");
  const queue = (account, state = "pending") =>
    rpc(account.client, "builder_feed_student_gallery_operator_queue", {
      p_state: state,
      p_offset: 0,
    });
  const decide = (
    actor,
    kind,
    request,
    choice = "approve",
    verified = true,
    days = 90,
  ) =>
    rpc(actor.client, "builder_feed_student_gallery_operator_decide", {
      p_kind: kind,
      p_request: request,
      p_choice: choice,
      p_verified: verified,
      p_days: days,
    });
  const watch = (account, review = false) =>
    rpc(account.client, "builder_feed_student_clip_access", {
      p_draft: mediaId,
      p_moderation: review,
    });
  const share = (enabled) =>
    rpc(teen.client, "builder_feed_student_gallery_share", {
      p_draft: mediaId,
      p_enabled: enabled,
    });
  const gallery = (account) =>
    rpc(account.client, "builder_feed_student_gallery_list", { p_offset: 0 });
  const quickDraft = randomUUID();
  const teenQuickDraft = randomUUID();
  const beginQuick = (account, id = quickDraft) =>
    rpc(account.client, "builder_feed_student_clip_begin_post", {
      p_draft: id,
    });
  assert.equal(
    (await rpc(teen.client, "builder_feed_student_mine")).clips_allowed,
    true,
    "legacy private clips are on and authorized",
  );
  assert.equal(
    (
      await rpc(teen.client, "builder_feed_student_mine", {
        p_include_drafts: false,
      })
    ).quick_clips_allowed,
    false,
    "legacy approvals do not authorize the new plus",
  );
  assert.equal(await beginQuick(teen), null);
  assert.ok(
    (
      await nobody.rpc("builder_feed_student_clip_begin_post", {
        p_draft: quickDraft,
      })
    ).error,
  );
  assert.equal(await galleryRequest(guardian, link), false);
  assert.equal(await participantRequest(teacher), false);
  assert.equal(await share(true), false);
  sql(
    "update builder_feed_private.student_project_settings set gallery_intake_open=true,participant_intake_open=true,gallery_open=true",
  );
  assert.equal(await galleryRequest(stranger, link), false);
  assert.equal(
    await galleryRequest(
      guardian,
      link,
      "request",
      "student-private-drafts-v1",
    ),
    false,
  );
  assert.equal(await galleryRequest(guardian, link), true);
  assert.equal(await galleryRequest(peerGuardian, peerLink), true);
  assert.equal(await share(true), false);
  assert.equal(
    await participantRequest(teacher, "request", "wrong-notice"),
    false,
  );
  assert.equal(await participantRequest(teacher), true);
  assert.equal(await participantRequest(moderator), true);
  assert.equal(await participantRequest(operator), true);
  assert.equal((await participantState(teacher)).status, "pending");
  assert.equal(await queue(stranger), null);
  assert.equal(await queue(moderator), null);
  assert.equal(await queue(guardian), null);
  assert.ok(
    (await nobody.rpc("builder_feed_student_gallery_operator_queue")).error,
  );
  assert.equal(await decide(moderator, "guardian", link), false);
  assert.equal(await decide(guardian, "guardian", link), false);
  assert.equal(await decide(operator, "participant", operator.id), false);
  assert.equal(
    await decide(operator, "guardian", link, "approve", false),
    false,
  );
  assert.equal(
    await decide(operator, "guardian", link, "approve", true, 10),
    false,
  );
  const pendingOps = await queue(operator);
  assert.equal(pendingOps.length, 4);
  assert.ok(
    pendingOps.every(
      (r) => !("email" in r) && !("receipt" in r) && !("contact" in r),
    ),
  );
  assert.equal(await decide(operator, "guardian", link), true);
  assert.equal(await decide(operator, "guardian", peerLink), true);
  assert.equal(await decide(operator, "participant", teacher.id), true);
  assert.equal(await decide(operator, "participant", moderator.id), true);
  assert.equal(await decide(operator, "participant", teacher.id), false);
  assert.equal((await participantState(teacher)).status, "approved");
  assert.equal((await queue(operator, "approved")).length, 4);
  assert.equal(
    await rpc(receiver.client, "builder_feed_student_save", story),
    true,
  );
  assert.equal(await watch(receiver), false);
  const quickState = await rpc(receiver.client, "builder_feed_student_mine", {
    p_include_drafts: false,
  });
  assert.equal(quickState.clips_allowed, false, "no draft payload requested");
  assert.equal(
    quickState.quick_clips_allowed,
    true,
    "verified plus capability still returned with no draft payload",
  );
  const teenQuickPath = teen.id + "/" + teenQuickDraft;
  assert.equal(await beginQuick(teen, teenQuickDraft), teenQuickPath);
  const quickPath = receiver.id + "/" + quickDraft;
  assert.equal(await beginQuick(receiver), quickPath);
  assert.equal(
    await beginQuick(receiver),
    quickPath,
    "second attempt reused the reservation",
  );
  assert.equal(
    await beginQuick(teen),
    null,
    "another account cannot reserve the same project",
  );
  assert.equal(await beginQuick(stranger), null);
  const readerDrafts = await rpc(receiver.client, "builder_feed_student_mine");
  assert.equal(
    readerDrafts.drafts.filter((d) => d.id === quickDraft).length,
    1,
  );
  assert.equal(
    await rpc(receiver.client, "builder_feed_student_clip_preview", {
      p_draft: quickDraft,
    }),
    null,
  );
  assert.equal(await share(true), true);
  const exact = "@draft_" + teen.id.slice(0, 8);
  const search = (account, handle = exact) =>
    rpc(account.client, "builder_feed_student_project_search", {
      p_handle: handle,
    });
  const focus = (account) =>
    rpc(account.client, "builder_feed_student_project_focus", {
      p_draft: mediaId,
    });
  assert.deepEqual(await search(receiver), [mediaId]);
  assert.deepEqual(await search(teacher, exact.toUpperCase()), [mediaId]);
  assert.deepEqual(await search(receiver, exact.slice(0, -1)), []);
  assert.deepEqual(await search(stranger), []);
  assert.equal(await focus(stranger), false);
  assert.ok(
    (
      await nobody.rpc("builder_feed_student_project_search", {
        p_handle: exact,
      })
    ).error,
  );
  sql(
    `insert into public.builder_blocks(blocker_id,blocked_id) values('${teen.id}','${receiver.id}')`,
  );
  assert.deepEqual(await search(receiver), []);
  assert.equal(await focus(receiver), false);
  sql(
    `delete from public.builder_blocks where blocker_id='${teen.id}' and blocked_id='${receiver.id}'`,
  );
  assert.equal(await focus(receiver), true);
  assert.deepEqual(await gallery(receiver), [mediaId]);
  assert.deepEqual(await gallery(teacher), [mediaId]);
  assert.equal(await watch(receiver), true);
  assert.equal(await watch(teacher), true);
  assert.equal(await watch(stranger), false);
  assert.equal(await gallery(stranger), null);
  assert.equal(await watch(teacher, true), false);
  assert.equal(await watch(moderator, true), false);
  assert.ok((await nobody.rpc("builder_feed_student_gallery_list")).error);
  assert.ok(
    (
      await receiver.client.rpc("builder_feed_student_clip_service_path", {
        p_draft: mediaId,
      })
    ).error,
  );
  assert.equal(await share(false), true);
  assert.deepEqual(await search(teacher), []);
  assert.equal(await focus(teacher), false);
  assert.equal(await watch(receiver), false);
  assert.equal(await share(true), true);
  assert.equal(await galleryRequest(peerGuardian, peerLink, "withdraw"), true);
  assert.equal(await beginQuick(receiver, randomUUID()), null);
  assert.equal(await watch(receiver), false);
  assert.equal(await watch(teacher), true);
  assert.equal(await galleryRequest(guardian, link, "withdraw"), true);
  assert.ok(
    (
      await teen.client.storage.from(bucket).upload(teenQuickPath, media, {
        contentType: "video/webm",
        upsert: false,
      })
    ).error,
    "legacy consent cannot be used to upload on a revoked new-composer reservation",
  );
  assert.equal(await beginQuick(teen, teenQuickDraft), null);
  assert.deepEqual(await search(teacher), []);
  assert.equal(await focus(teacher), false);
  assert.equal(await watch(teacher), false);
  assert.equal(await galleryRequest(guardian, link), true);
  assert.equal(await decide(operator, "guardian", link), true);
  assert.equal(await watch(teacher), false);
  assert.equal(await share(true), true);
  assert.equal(await watch(teacher), true);
  assert.equal(
    await decide(operator, "participant", teacher.id, "revoke"),
    true,
  );
  assert.equal((await participantState(teacher)).status, "revoked");
  assert.equal(await watch(teacher), false);
  assert.equal(await participantRequest(teacher), true);
  assert.equal(
    await decide(operator, "participant", teacher.id, "decline"),
    true,
  );
  assert.equal((await participantState(teacher)).status, "declined");
  assert.equal(await watch(teacher), false);
  assert.equal(await participantRequest(teacher), true);
  assert.equal(await decide(operator, "participant", teacher.id), true);
  assert.equal(await watch(teacher), true);
  assert.equal(await decide(operator, "guardian", link, "revoke"), true);
  assert.equal(await watch(teacher), false);
  assert.equal(await galleryRequest(guardian, link), true);
  assert.equal(await decide(operator, "guardian", link), true);
  assert.equal(await watch(teacher), false);
  assert.equal(await share(true), true);
  assert.equal(
    await rpc(teacher.client, "builder_feed_student_gallery_report", {
      p_draft: mediaId,
      p_reason: "private_info",
    }),
    true,
  );
  assert.equal(await watch(teacher), false);
  assert.equal(
    await watch(teen),
    true,
    "a report alone must not hide the clip for its owner",
  );
  assert.equal(
    await watch(moderator),
    true,
    "a report alone must not hide the clip for other eligible viewers",
  );
  assert.equal(await watch(moderator, true), true);
  const held = (
    await rpc(moderator.client, "builder_feed_student_gallery_report_queue")
  )[0];
  assert.ok(held && !("reporter" in held));
  const reportQueue = (account) =>
    rpc(account.client, "builder_feed_student_gallery_report_queue");
  const decideReport = (account, report, decision) =>
    rpc(account.client, "builder_feed_student_gallery_review", {
      p_report: report,
      p_decision: decision,
    });
  // A pending report never gives the operator normal Feed access.
  const assertNoNormalViewing = async () => {
    assert.equal(await gallery(operator), null);
    assert.deepEqual(await search(operator), []);
    assert.equal(await focus(operator), false);
    assert.equal(await watch(operator), false);
  };
  await assertNoNormalViewing();
  assert.equal(await reportQueue(operator), null, "operator only");
  assert.equal(await watch(operator, true), false);
  assert.equal(await decideReport(operator, held.id, "dismiss"), false);
  assert.equal(await reportQueue(stranger), null, "unrelated adult member");
  assert.equal(await watch(stranger, true), false);

  sql(
    `insert into builder_feed_private.members(user_id) values('${operator.id}');
    insert into builder_feed_private.moderators(user_id) values('${operator.id}');`,
  );
  assert.equal((await participantState(operator)).status, "pending");
  assert.equal((await reportQueue(operator))[0].id, held.id);
  assert.equal(await watch(operator, true), true);
  await assertNoNormalViewing();
  assert.equal(await decideReport(operator, held.id, "dismiss"), true);
  assert.equal(
    await watch(operator, true),
    false,
    "review-only video ends when the report is closed",
  );
  assert.equal(
    await rpc(teacher.client, "builder_feed_student_gallery_report", {
      p_draft: mediaId,
      p_reason: "other",
    }),
    true,
  );
  const nextHeld = (await reportQueue(moderator))[0];
  assert.ok(nextHeld && nextHeld.id !== held.id);
  assert.equal(await watch(operator, true), true);
  sql(
    `update builder_feed_private.student_gallery_operators set revoked_at=now() where user_id='${operator.id}'`,
  );
  assert.equal(
    await rpc(operator.client, "builder_feed_can_review"),
    true,
    "still an adult moderator",
  );
  assert.equal(
    await reportQueue(operator),
    null,
    "adult moderator only after operator revocation",
  );
  assert.equal(await watch(operator, true), false);
  assert.equal(await decideReport(operator, nextHeld.id, "hide"), false);
  await assertNoNormalViewing();
  assert.equal(
    await rpc(teacher.client, "builder_feed_student_gallery_review", {
      p_report: nextHeld.id,
      p_decision: "dismiss",
    }),
    false,
  );
  assert.equal(
    await rpc(moderator.client, "builder_feed_student_gallery_review", {
      p_report: nextHeld.id,
      p_decision: "hide",
    }),
    true,
  );
  assert.equal(await watch(teacher), false);
  assert.equal(
    await watch(teen),
    false,
    "a moderator hide applies to every viewer",
  );
  assert.equal(await watch(moderator), false);
  assert.equal(await watch(moderator, true), false);
  assert.equal(await galleryRequest(guardian, link, "withdraw"), true);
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
    "update builder_feed_private.student_project_settings set intake_open=false,drafts_open=false,clips_open=false,gallery_intake_open=false,participant_intake_open=false,gallery_open=false",
  );
}
console.log(
  "Student projects: dedicated operator, one-time verification, shared visibility, Range, moderation and removal passed.",
);
