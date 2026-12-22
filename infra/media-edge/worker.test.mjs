import assert from "node:assert/strict";
import { test } from "node:test";
import { createEdgeApplication } from "./worker.mjs";
const base = "https://app.fixture.invalid",
  storage = "https://storage.fixture.invalid",
  secret = "synthetic fixture secret only 1234567890";
const env = {
  PUBLIC_APP_ORIGIN: base,
  SUPABASE_STORAGE_ORIGIN: storage,
  PRIVATE_MEDIA_EDGE_AUTH_SECRET: secret,
};
const draft = "00000000-0000-4000-8000-000000000001",
  key = "00000000-0000-4000-8000-000000000002/" + draft;
const src =
  storage +
  "/storage/v1/object/sign/student-project-clips/" +
  key +
  "?token=fixture";
const req = () =>
  new Request(base + "/api/builder-feed/student-clip?draft=" + draft, {
    headers: { Cookie: "fixture_cookie=synthetic", Range: "bytes=0-1" },
  });
const auth = (value = src, headers = {}) =>
  Response.json({ key, src: value }, { headers });
test("two metadata authorization calls, one separate storage request; no media via app", async () => {
  const calls = [];
  const worker = createEdgeApplication(env, async (request) => {
    calls.push(request.url);
    if (request.url.startsWith(base)) {
      assert.equal(
        new URL(request.url).pathname,
        "/api/builder-feed/media-edge-authorize",
      );
      assert.equal(request.headers.get("Cookie"), "fixture_cookie=synthetic");
      assert.equal(request.headers.get("X-Private-Media-Edge-Auth"), secret);
      assert.deepEqual(await request.json(), { draft, review: false });
      return auth();
    }
    assert.equal(request.url, src);
    assert.equal(request.headers.get("Cookie"), null);
    assert.equal(request.headers.get("X-Private-Media-Edge-Auth"), null);
    assert.equal(request.headers.get("Range"), "bytes=0-1");
    return new Response(new Uint8Array([1, 2]), {
      status: 206,
      headers: {
        "Content-Type": "video/mp4",
        "Content-Length": "2",
        "Content-Range": "bytes 0-1/4",
      },
    });
  });
  const response = await worker(req());
  assert.equal(response.status, 206);
  assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [1, 2]);
  assert.equal(calls.length, 3);
  assert.equal(calls[1], src);
  assert.ok(calls[0].startsWith(base));
  assert.ok(calls[2].startsWith(base));
});
test("foreign origin, incorrect key path, and session rotation fail closed", async () => {
  for (const response of [
    auth(
      "https://unexpected.invalid" + new URL(src).pathname + "?token=fixture",
    ),
    auth(src.replace(key, "unexpected")),
    auth(src, { "Set-Cookie": "fixture_cookie=rotated" }),
  ]) {
    let calls = 0;
    const worker = createEdgeApplication(env, async () => {
      calls++;
      return response;
    });
    assert.equal((await worker(req())).status, 404);
    assert.equal(calls, 1);
  }
});
test("unconfigured and signed-out requests never contact origin", async () => {
  let calls = 0;
  const send = async () => {
    calls++;
    return auth();
  };
  assert.equal(
    (
      await createEdgeApplication(
        { ...env, PRIVATE_MEDIA_EDGE_AUTH_SECRET: "" },
        send,
      )(req())
    ).status,
    404,
  );
  assert.equal(
    (
      await createEdgeApplication(
        env,
        send,
      )(new Request(base + "/api/builder-feed/student-clip?draft=" + draft))
    ).status,
    404,
  );
  assert.equal(calls, 0);
});
