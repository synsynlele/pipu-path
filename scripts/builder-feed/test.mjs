import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const a = "11111111-1111-4111-8111-111111111111";
const b = "22222222-2222-4222-8222-222222222222";
const youth = "33333333-3333-4333-8333-333333333333";
const stranger = "44444444-4444-4444-8444-444444444444";
const id = "55555555-5555-4555-8555-555555555555";
const second = "66666666-6666-4666-8666-666666666666";

await db.exec(`
  create role authenticated;
  create role anon;
  create schema auth;
  create schema storage;
  create function auth.uid() returns uuid language sql stable as
    $$select nullif(current_setting('fixture.user_id',true),'')::uuid$$;
  create function storage.foldername(text) returns text[] language sql immutable as $$select string_to_array($1,'/')$$;
  create table public.profiles(id uuid primary key,username text,age_band text,account_status text,deleted_at timestamptz);
  create table public.onboarding_checkpoints(user_id uuid primary key,status text);
  create table public.builder_blocks(blocker_id uuid,blocked_id uuid,primary key(blocker_id,blocked_id));
  create table storage.buckets(id text,name text,public bool,file_size_limit bigint,allowed_mime_types text[]);
  create table storage.objects(bucket_id text,name text primary key);
  alter table storage.objects enable row level security;
  grant usage on schema storage, auth to authenticated;
  grant select,insert,delete on storage.objects to authenticated;
  insert into profiles values
    ('${a}','ada','18_24','active',null),('${b}','bayo','25_plus','active',null),
    ('${youth}','sim','16_17','active',null),('${stranger}','chi','25_plus','active',null);
  insert into onboarding_checkpoints select id,'completed' from profiles;
`);
await db.exec(
  await readFile(
    new URL(
      "../../supabase/migrations/20261212154822_builder_feed.sql",
      import.meta.url,
    ),
    "utf8",
  ),
);
await db.query(
  "insert into builder_feed_private.members values ($1),($2),($3)",
  [a, b, youth],
);

async function user(uid, role = "authenticated") {
  await db.exec("reset role");
  await db.query("select set_config('fixture.user_id',$1,false)", [uid]);
  await db.exec(`set role ${role}`);
}
async function rpc(sql, params = []) {
  return (await db.query(`select ${sql} as result`, params)).rows[0].result;
}
const feed = (following = false) =>
  rpc("public.builder_feed_list($1,0)", [following]);
const reserve = (post) => rpc("public.builder_feed_reserve($1)", [post]);
const post = (x) =>
  rpc(
    "public.builder_feed_publish($1,'Fixing the manual tally','I changed the ordering rule.')",
    [x],
  );
const act = (kind, x = id, enabled = true, reason = null) =>
  rpc("public.builder_feed_action($1,$2,$3,$4)", [kind, x, enabled, reason]);
const visible = (x) =>
  rpc("public.builder_feed_object_visible($1)", [`${a}/${x}`]);

await user(stranger);
assert.equal((await feed()).access, false);
assert.equal(await reserve(id), false);
await user(youth);
assert.equal((await feed()).access, false);
assert.equal(await reserve(id), false);
await user("", "anon");
await assert.rejects(feed());
await user(a);
await assert.rejects(
  db.query("insert into storage.objects values ('builder-clips',$1)", [
    `${a}/${id}`,
  ]),
);
assert.equal(await reserve(id), true);
assert.equal(await post(id), false, "no post without object");
await db.query("insert into storage.objects values ('builder-clips',$1)", [
  `${a}/${id}`,
]);
assert.equal(await post(id), true);
assert.equal(await act("follow"), false, "cannot follow oneself");
assert.equal(await reserve(second), true);
await db.query("insert into storage.objects values ('builder-clips',$1)", [
  `${a}/${second}`,
]);
assert.equal(await post(second), true);
for (const n of [7, 8, 9])
  assert.equal(await reserve(`aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa${n}`), true);
assert.equal(
  await reserve("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa0"),
  false,
  "upload cap",
);
assert.equal(
  await rpc("public.builder_feed_save_card('Studio Builder',true)"),
  false,
);
await db.query("insert into storage.objects values ('builder-avatars',$1)", [
  `${a}/avatar`,
]);
assert.equal(
  await rpc("public.builder_feed_save_card('Studio Builder',true)"),
  true,
);
await user(b);
const search = (q) => rpc("public.builder_feed_search($1)", [q]);
assert.deepEqual(
  (await search("@ADA")).builders.map((x) => x.handle),
  ["ada"],
);
assert.deepEqual((await search("@@")).builders, []);
const title = (await feed()).posts.find((x) => x.id === id).title;
assert.ok((await search(title)).builds.some((x) => x.id === id));
assert.equal((await feed()).posts.length, 2);
assert.equal((await feed(true)).posts.length, 0);
assert.equal(await visible(id), true);
assert.equal(await act("follow"), true);
assert.equal((await feed(true)).posts.length, 2);
assert.deepEqual(await rpc("public.builder_feed_cards(array[$1::uuid])", [a]), [
  { id: a, handle: "ada", name: "Studio Builder", photo: true },
]);
assert.equal(
  (await rpc("public.builder_feed_profile_stats($1)", [a])).followers,
  1,
);
assert.equal(
  (await rpc("public.builder_feed_profile_stats($1)", [b])).following,
  1,
);
assert.equal(
  await rpc("public.builder_feed_avatar_visible($1)", [`${a}/avatar`]),
  true,
);
await assert.rejects(
  db.query("insert into storage.objects values ('builder-avatars',$1)", [
    `${a}/wrong`,
  ]),
);

assert.equal(await act("follow", id, false), true);
assert.equal((await feed(true)).posts.length, 0);
await act("view");
await act("view");
await act("like");
await act("like");
const metrics = (await feed()).posts.find((p) => p.id === id);
assert.equal(metrics.views, 1);
assert.equal(metrics.likes, 1);
assert.equal(
  await rpc(
    "public.builder_feed_comment_action('add',$1,'Could this work with labels?')",
    [id],
  ),
  true,
);
assert.equal(
  await rpc(
    "public.builder_feed_comment_action('add',$1,'See https://example.com')",
    [id],
  ),
  false,
);
let comments = await rpc("public.builder_feed_comments($1)", [id]);
assert.equal(comments[0].name, "bayo");
assert.equal(comments[0].mine, true);
const commentId = comments[0].id;
const engagement = () => rpc("public.builder_feed_engagement($1)", [id]);
assert.deepEqual(
  (await engagement()).people,
  [],
  "viewers cannot list other people",
);

assert.equal(await act("repost"), true);
assert.equal((await feed()).posts.find((p) => p.id === id).reposted, true);
assert.equal(
  (await rpc("public.builder_feed_list(false,0,$1)", [a])).posts.length,
  2,
);
assert.equal(await act("follow", id), true);
await user(a);
const activity = () => rpc("public.builder_feed_activity()");
let activityRows = await activity();
assert.deepEqual(activityRows.map((x) => x.kind).sort(), [
  "comment",
  "follow",
  "like",
  "repost",
]);
assert.ok(
  activityRows.every((x) => x.names.length === 1 && x.names[0] === "bayo"),
);
assert.equal(activityRows.find((x) => x.kind === "comment").comment, commentId);
assert.equal(
  (await rpc("public.builder_feed_comments($1,$2)", [id, commentId]))[0].id,
  commentId,
);
assert.equal(
  (await rpc("public.builder_feed_list(false,0,null,$1)", [id])).posts[0].id,
  id,
);
await user(b);
assert.deepEqual(await activity(), []);
assert.deepEqual(
  (await rpc("public.builder_feed_list(false,0,null,$1)", [id])).posts,
  [],
);
await db.exec("reset role");
await db.query("insert into builder_feed_private.members values ($1)", [
  stranger,
]);
const bPost = "77777777-7777-4777-8777-777777777777";
await user(b);
assert.equal(await reserve(bPost), true);
await db.query("insert into storage.objects values ('builder-clips',$1)", [
  `${b}/${bPost}`,
]);
assert.equal(await post(bPost), true);
await user(stranger);
assert.equal(
  (await rpc("public.builder_feed_comments($1)", [id]))[0].id,
  commentId,
);
assert.deepEqual((await engagement()).people, []);
assert.equal(await act("view", id), true);
await user(a);
const ownerEngagement = await engagement();
assert.deepEqual(
  ownerEngagement.people.map((x) => x.id),
  [b],
  "a view alone never reveals who watched",
);
assert.ok(ownerEngagement.views >= 2);
await user(stranger);
assert.equal(await act("like", id), true);
await user(a);
assert.equal((await activity()).filter((x) => x.kind === "like").length, 1);
assert.equal((await activity()).find((x) => x.kind === "like").total, 2);
await user(stranger);
assert.equal(await act("like", id, false), true);
assert.equal(await act("follow", bPost), true);
const repost = (await feed(true)).posts.find((p) => p.id === id);
assert.equal(repost.handle, "ada", "repost preserves original attribution");
assert.equal(repost.reshared_by, "bayo");
assert.equal(
  await rpc("public.builder_feed_comment_action('report',$1)", [commentId]),
  true,
);
assert.deepEqual(await rpc("public.builder_feed_comments($1)", [id]), []);
await user(b);
assert.equal(await act("repost", id, false), true);
assert.equal(
  await rpc("public.builder_feed_comment_action('delete',$1)", [commentId]),
  true,
);
await user(stranger);
assert.equal(
  (await feed(true)).posts.some((p) => p.id === id),
  false,
);
await db.exec("reset role");
await db.query("delete from builder_feed_private.members where user_id=$1", [
  stranger,
]);
await user(b);

assert.equal(await act("remove"), false);
assert.equal(await act("report", second, true, "private_info"), true);
assert.equal((await feed()).posts.length, 2);
assert.equal(await rpc("public.builder_feed_inspiration($1)", [second]), null);
assert.equal(await act("block"), true);
assert.deepEqual((await search("@ada")).builders, []);
assert.ok((await search(title)).builds.every((x) => x.author !== a));
assert.deepEqual(
  await rpc("public.builder_feed_cards(array[$1::uuid])", [a]),
  [],
);
assert.equal(await rpc("public.builder_feed_profile_stats($1)", [a]), null);
assert.equal(
  await rpc("public.builder_feed_avatar_visible($1)", [`${a}/avatar`]),
  false,
);
assert.equal(await visible(id), false);
assert.equal(
  (await feed()).posts.every((p) => p.author === b),
  true,
);
await user(a);
assert.deepEqual(await activity(), [], "blocking hides all related activity");
assert.deepEqual(
  (await engagement()).people,
  [],
  "blocking removes names from owner insights",
);
assert.equal(await act("remove"), true);
assert.equal(await engagement(), null);
assert.equal(await visible(id), false);
assert.equal(
  (
    await db.query("delete from storage.objects where name=$1 returning name", [
      `${a}/${id}`,
    ])
  ).rows.length,
  1,
);
await user(stranger);
assert.equal(
  (await db.query("select name from storage.objects")).rows.length,
  0,
);
await db.exec("reset role");
await db.query(
  "insert into builder_feed_private.members(user_id) values ($1)",
  [stranger],
);
const modPost = "88888888-8888-4888-8888-888888888888";
await user(stranger);
assert.equal(await reserve(modPost), true);
await db.query("insert into storage.objects values ('builder-clips',$1)", [
  `${stranger}/${modPost}`,
]);
assert.equal(await post(modPost), true);
await user(a);
assert.equal(await act("report", modPost, true, "private_info"), true);
assert.equal(await rpc("public.builder_feed_report_queue()"), null);
assert.equal(
  await rpc("public.builder_feed_review_report($1,'remove')", [modPost]),
  false,
);
await db.exec("reset role");
await db.query("insert into builder_feed_private.moderators values ($1)", [b]);
await user(b);
assert.equal(
  (await rpc("public.builder_feed_report_queue()")).find(
    (x) => x.id === modPost,
  ).reports,
  1,
);
assert.equal(
  await rpc("public.builder_feed_review_report($1,'remove')", [modPost]),
  true,
);
assert.equal(
  (await rpc("public.builder_feed_report_queue()")).some(
    (x) => x.id === modPost,
  ),
  false,
);
assert.equal(
  await rpc("public.builder_feed_object_visible($1)", [
    `${stranger}/${modPost}`,
  ]),
  false,
);
await db.close();
console.log(
  "Builder Feed: pilot gate, upload reservation, publication, follow, deduplicated views/likes, reports, blocking, inspiration and removal passed.",
);
