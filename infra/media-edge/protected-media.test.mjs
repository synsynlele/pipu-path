import assert from "node:assert/strict";
import { test } from "node:test";
import { createProtectedMediaHandler, parseRange } from "./protected-media.mjs";
const draft = "00000000-0000-4000-8000-000000000001",
  owner = "00000000-0000-4000-8000-000000000002";
const path = owner + "/" + draft,
  other = "00000000-0000-4000-8000-000000000003/" + draft;
const req = (opts = {}) =>
  new Request(
    "https://fixture.invalid/api/builder-feed/student-clip?draft=" +
      draft +
      (opts.review ? "&review=1" : ""),
    { headers: opts.range ? { Range: opts.range } : {} },
  );
const encoded = (opts = {}) =>
  new Response(opts.body ?? new Uint8Array([1, 2, 3, 4]), {
    status: opts.status ?? 200,
    headers: {
      "Content-Type": opts.type ?? "video/mp4",
      "Content-Length": String(opts.length ?? 4),
      ...(opts.range ? { "Content-Range": opts.range } : {}),
    },
  });
const make = (decisions, response = encoded()) => {
  let checks = 0,
    reads = 0;
  const handler = createProtectedMediaHandler({
    authorize: async () => decisions[checks++],
    readObject: async (key) => {
      reads++;
      assert.equal(key, path);
      return response;
    },
  });
  return { handler, counts: () => ({ checks, reads }) };
};
test("authenticated full response is private and checked twice", async () => {
  const x = make([path, path]);
  const r = await x.handler(req());
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("Cache-Control"), "private, no-store");
  assert.deepEqual([...new Uint8Array(await r.arrayBuffer())], [1, 2, 3, 4]);
  assert.deepEqual(x.counts(), { checks: 2, reads: 1 });
});
test("no access means no object read; revocation after storage means no bytes", async () => {
  for (const [decisions, counts] of [
    [[null], { checks: 1, reads: 0 }],
    [[path, null], { checks: 2, reads: 1 }],
    [[path, other], { checks: 2, reads: 1 }],
  ]) {
    const x = make(decisions);
    const r = await x.handler(req());
    assert.equal(r.status, 404);
    assert.equal((await r.arrayBuffer()).byteLength, 0);
    assert.deepEqual(x.counts(), counts);
  }
});
test("only canonical key and exact media route", async () => {
  const x = make([owner + "/another"]);
  assert.equal((await x.handler(req())).status, 404);
  assert.equal(x.counts().reads, 0);
  const y = make([path]);
  assert.equal(
    (
      await y.handler(
        new Request(
          "https://fixture.invalid/api/builder-feed/student-clip?draft=" +
            draft +
            "&draft=" +
            draft,
        ),
      )
    ).status,
    404,
  );
  assert.equal(y.counts().checks, 0);
});
test("valid ranges preserve bounded response and invalid range fails before storage", async () => {
  const x = make(
    [path, path],
    encoded({
      status: 206,
      length: 2,
      body: new Uint8Array([2, 3]),
      range: "bytes 1-2/4",
    }),
  );
  const r = await x.handler(req({ range: "bytes=1-2" }));
  assert.equal(r.status, 206);
  assert.equal(r.headers.get("Content-Range"), "bytes 1-2/4");
  assert.deepEqual([...new Uint8Array(await r.arrayBuffer())], [2, 3]);
  const y = make([path]);
  assert.equal((await y.handler(req({ range: "bytes=0-1,2-3" }))).status, 416);
  assert.equal(y.counts().reads, 0);
  assert.equal(parseRange("bytes=-9999999999").suffix, 2 * 1024 * 1024);
});
test("malformed, oversized, truncated, or nonvideo upstream never serves bytes", async () => {
  for (const resp of [
    encoded({ length: 3 }),
    encoded({ length: 5 }),
    encoded({ length: 3000000 }),
    encoded({ type: "text/html" }),
    encoded({ status: 206, length: 4, range: "bytes 0-3/4" }),
  ]) {
    const x = make([path, path], resp);
    const r = await x.handler(req());
    assert.equal(r.status, 404);
    assert.equal((await r.arrayBuffer()).byteLength, 0);
  }
  const x = make(
    [path, path],
    encoded({
      status: 206,
      length: 2,
      body: new Uint8Array([1, 2]),
      range: "bytes 0-1/4",
    }),
  );
  assert.equal((await x.handler(req({ range: "bytes=1-2" }))).status, 404);
});
test("range 416 is re-authorized; thrown provider error never serves", async () => {
  const x = make(
    [path, null],
    new Response(null, {
      status: 416,
      headers: { "Content-Range": "bytes */4" },
    }),
  );
  assert.equal((await x.handler(req({ range: "bytes=99-100" }))).status, 404);
  const handler = createProtectedMediaHandler({
    authorize: async () => path,
    readObject: async () => {
      throw new Error("fixture failed");
    },
  });
  assert.equal((await handler(req())).status, 404);
});
