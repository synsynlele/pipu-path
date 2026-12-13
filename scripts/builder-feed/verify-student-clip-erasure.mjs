// Real disposable Storage/Auth APIs; a synthetic lease models the already
// reviewed, schema-checked database phase. Never use actual identities.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
assert.equal(process.env.E2E_BUILDER_ISOLATED_CONFIRMED, "yes");
const bucket = "student-project-clips";
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(
  url.href,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  options,
);
const nobody = createClient(
  url.href,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  options,
);

function sql(statement) {
  execFileSync("npx", ["supabase", "db", "query", "--local", statement], {
    stdio: ["ignore", "ignore", "inherit"],
    timeout: 25000,
  });
}
function ok(response, label) {
  assert.ok(
    !response.error,
    `Isolated ${label}: ${response.error?.code ?? response.error?.message ?? "unexpected failure"}`,
  );
  return response.data;
}
async function account() {
  const fixture = ok(
    await admin.auth.admin.createUser({
      email: `erase-${randomUUID()}@example.test`,
      password: `Erase-${randomUUID()}!`,
      email_confirm: true,
    }),
    "fixture identity",
  );
  const id = fixture.user.id;
  assert.match(id, /^[a-f0-9-]{36}$/);
  return id;
}
const target = await account();
const other = await account();
const operator = await account();
const targetDraft = randomUUID(),
  otherDraft = randomUUID();
const targetPath = `${target}/${targetDraft}`,
  otherPath = `${other}/${otherDraft}`;
const asset = Buffer.from(
  await readFile("scripts/builder-feed/synthetic-clip.b64", "utf8"),
  "base64",
);
ok(
  await admin.storage
    .from(bucket)
    .upload(targetPath, asset, { contentType: "video/webm", upsert: false }),
  "target upload",
);
ok(
  await admin.storage
    .from(bucket)
    .upload(otherPath, asset, { contentType: "video/webm", upsert: false }),
  "unrelated upload",
);
// Models a private service-owned object with no account ownership metadata.
sql(
  `update storage.objects set owner=null,owner_id=null where bucket_id='${bucket}' and name in ('${targetPath}','${otherPath}')`,
);

const request = randomUUID(),
  lease = randomUUID();
const args = { request_id_input: request, lease_token_input: lease };
sql(
  `insert into public.platform_admins(user_id,role) values('${operator}','operator')`,
);
sql(`insert into public.account_deletion_requests(id,user_id,status,reviewed_by,reviewed_at)
  values('${request}','${target}','reviewing','${operator}',now())`);
sql(`insert into public.account_deletion_jobs(request_id,target_user_id,operator_id,state,phase,lease_token,lease_until)
  values('${request}','${target}','${operator}','processing','database','${lease}',now()+interval '10 minutes')`);
sql(`insert into builder_feed_private.student_clip_reservations(draft_id,owner_id,removal_started_at)
  values('${targetDraft}','${target}',now()),('${otherDraft}','${other}',null)`);

assert.ok((await nobody.rpc("account_deletion_storage_batch", args)).error);
assert.ok(
  (
    await admin.rpc("account_deletion_storage_batch", {
      ...args,
      lease_token_input: randomUUID(),
    })
  ).error,
);
assert.deepEqual(
  ok(await admin.rpc("account_deletion_storage_batch", args), "first batch"),
  [{ bucket, path: targetPath }],
);
assert.deepEqual(
  ok(await admin.rpc("account_deletion_storage_batch", args), "storage retry"),
  [{ bucket, path: targetPath }],
);
ok(await admin.auth.admin.deleteUser(target), "synthetic Auth removal");
const pending = await admin.rpc("finish_account_deletion_job", args);
assert.equal(pending.error?.message, "PRIVACY_DELETION_NOT_VERIFIED");
sql(`do $$ begin if not exists(select 1 from builder_feed_private.student_clip_reservations where owner_id='${target}')
  then raise exception 'A remaining backing object cleared a tombstone'; end if; end $$`);
ok(
  await admin.storage.from(bucket).remove([targetPath]),
  "exact target object removal",
);
assert.ok((await admin.storage.from(bucket).download(targetPath)).error);
assert.deepEqual(
  ok(
    await admin.rpc("account_deletion_storage_batch", args),
    "clear storage batch",
  ),
  [],
);
sql(
  `update public.platform_admins set status='revoked',revoked_at=now() where user_id='${operator}'`,
);
assert.equal(
  (await admin.rpc("finish_account_deletion_job", args)).error?.message,
  "PRIVACY_OPERATOR_REVOKED",
);
sql(
  `update public.platform_admins set status='active',revoked_at=null where user_id='${operator}'`,
);
ok(await admin.rpc("finish_account_deletion_job", args), "verified completion");
sql(`do $$ begin
  if exists(select 1 from builder_feed_private.student_clip_reservations where owner_id='${target}') then raise exception 'Target reservation remains'; end if;
  if not exists(select 1 from builder_feed_private.student_clip_reservations where owner_id='${other}') then raise exception 'Unrelated reservation was removed'; end if;
  if not exists(select 1 from public.account_deletion_jobs where request_id='${request}' and state='fulfilled' and phase='verified' and target_user_id is null) then raise exception 'Verified completion receipt absent'; end if;
end $$`);
const unrelated = ok(
  await admin.storage.from(bucket).download(otherPath),
  "unrelated object",
);
assert.deepEqual(Buffer.from(await unrelated.arrayBuffer()), asset);
console.log(
  "Student account erasure proof: exact student bucket/owner-prefix, missing metadata, lease denial, retry, verified tombstone cleanup, and unrelated object preservation.",
);
