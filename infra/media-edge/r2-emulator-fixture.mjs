// Test harness for Miniflare's actual R2 API implementation, entirely local.
// It explicitly binds only a newly instantiated dummy bucket; no account creds.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Miniflare } from "miniflare";
const key =
  "00000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000001";
const alternate = key.replace(/0002\//, "0003/");
const draft = key.split("/")[1];
const core = await readFile(
  new URL("./protected-media.mjs", import.meta.url),
  "utf8",
);
const reader = await readFile(
  new URL("./r2-private-reader.mjs", import.meta.url),
  "utf8",
);
const script = `
import {createProtectedMediaHandler} from "./protected-media.mjs";
import {readPrivateR2Clip} from "./r2-private-reader.mjs";
export default {fetch(request,env){
 let checked=0;
 const cookie=request.headers.get("Cookie");
 const authorize=async ({draft})=>{
   checked++;
   if(draft!=="${draft}" || !["fixture=allowed","fixture=revoke"].includes(cookie)) return null;
   if(cookie==="fixture=revoke" && checked>1) return null;
   return "${key}";
 };
 return createProtectedMediaHandler({authorize,readObject:(key,range,signal)=>readPrivateR2Clip(env.MEDIA,key,range,signal)})(request);
}};
`;
const mf = new Miniflare({
  compatibilityDate: "2026-08-06",
  modules: true,
  modulesRoot: process.cwd(),
  modules: [
    { type: "ESModule", path: "entry.mjs", contents: script },
    { type: "ESModule", path: "protected-media.mjs", contents: core },
    { type: "ESModule", path: "r2-private-reader.mjs", contents: reader },
  ],
  r2Buckets: { MEDIA: "synthetic-media-only" },
});
try {
  const bucket = await mf.getR2Bucket("MEDIA");
  const file = await readFile(process.argv[2]);
  await bucket.put(key, file, { httpMetadata: { contentType: "video/mp4" } });
  await bucket.put(alternate, new Uint8Array([99]), {
    httpMetadata: { contentType: "video/mp4" },
  });
  const url =
    "http://fixture.invalid/api/builder-feed/student-clip?draft=" + draft;
  const get = (cookie, range) =>
    mf.dispatchFetch(url, {
      headers: {
        ...(cookie ? { Cookie: cookie } : {}),
        ...(range ? { Range: range } : {}),
      },
    });
  let r = await get("fixture=allowed");
  assert.equal(r.status, 200);
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), file);
  assert.equal(r.headers.get("Cache-Control"), "private, no-store");
  for (const [range, from, to] of [
    ["bytes=10-19", 10, 20],
    ["bytes=-8", file.length - 8, file.length],
    ["bytes=15-", 15, file.length],
  ]) {
    r = await get("fixture=allowed", range);
    assert.equal(r.status, 206);
    assert.deepEqual(
      Buffer.from(await r.arrayBuffer()),
      file.subarray(from, to),
    );
    assert.equal(
      r.headers.get("Content-Range"),
      `bytes ${from}-${to - 1}/${file.length}`,
    );
  }
  r = await get("fixture=allowed", `bytes=${file.length}-`);
  assert.equal(r.status, 416);
  r = await get(null);
  assert.equal(r.status, 404);
  assert.equal((await r.arrayBuffer()).byteLength, 0);
  r = await get("fixture=revoke", "bytes=0-9");
  assert.equal(r.status, 404);
  assert.equal((await r.arrayBuffer()).byteLength, 0);
  await bucket.delete(key);
  r = await get("fixture=allowed");
  assert.equal(r.status, 404);
  assert.equal((await r.arrayBuffer()).byteLength, 0);
  assert.equal((await bucket.head(alternate)).size, 1);
  console.log(
    "Local Cloudflare Workers + R2 emulation: real MP4/full/range/suffix, 416, anonymous denial, revoke-on-recheck, exact deletion and unrelated-object isolation passed.",
  );
} finally {
  await mf.dispose();
}
