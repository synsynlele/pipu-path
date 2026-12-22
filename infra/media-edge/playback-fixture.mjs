// Isolated end-to-end media-decoder rehearsal. No real credentials or network services.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { chromium } from "@playwright/test";
import { createEdgeApplication } from "./worker.mjs";
const base = "https://app.fixture.invalid",
  storage = "https://storage.fixture.invalid";
const env = {
  PUBLIC_APP_ORIGIN: base,
  SUPABASE_STORAGE_ORIGIN: storage,
  PRIVATE_MEDIA_EDGE_AUTH_SECRET: "synthetic-only 123456789012345678901234",
};
const draft = "00000000-0000-4000-8000-000000000001",
  key = "00000000-0000-4000-8000-000000000002/" + draft;
const src =
  storage +
  "/storage/v1/object/sign/student-project-clips/" +
  key +
  "?token=fixture";
const file = await readFile(
  process.argv[2] ?? new URL("../../dummy.mp4", import.meta.url),
);
let auth = 0,
  storageCalls = 0,
  authResponseBytes = 0,
  storageBytes = 0,
  revoked = false,
  revokeAfterFetch = false;
const edge = createEdgeApplication(env, async (request) => {
  if (request.url.startsWith(base)) {
    assert.equal(
      new URL(request.url).pathname,
      "/api/builder-feed/media-edge-authorize",
    );
    auth++;
    const body = await request.json();
    assert.equal(body.draft, draft);
    if (revoked || request.headers.get("Cookie") !== "fixture_cookie=allowed")
      return new Response(null, { status: 404 });
    const response = JSON.stringify({ key, src });
    authResponseBytes += Buffer.byteLength(response);
    return new Response(response, {
      headers: { "Content-Type": "application/json" },
    });
  }
  assert.equal(request.url, src);
  assert.equal(request.headers.has("Cookie"), false);
  storageCalls++;
  let start = 0,
    end = file.length - 1,
    status = 200;
  const raw = request.headers.get("Range");
  if (raw) {
    const m = /^bytes=(\d+)-(\d*)$/.exec(raw);
    if (!m)
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": "bytes */" + file.length },
      });
    start = Number(m[1]);
    end = m[2] ? Math.min(Number(m[2]), file.length - 1) : file.length - 1;
    if (start > end)
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": "bytes */" + file.length },
      });
    status = 206;
  }
  const bytes = file.subarray(start, end + 1);
  storageBytes += bytes.length;
  if (revokeAfterFetch) revoked = true;
  return new Response(bytes, {
    status,
    headers: {
      "Content-Type": "video/mp4",
      "Content-Length": String(bytes.length),
      ...(status === 206
        ? { "Content-Range": `bytes ${start}-${end}/${file.length}` }
        : {}),
    },
  });
});
const requestPath = "/api/builder-feed/student-clip?draft=" + draft;
const headers = (x) => ({ Cookie: "fixture_cookie=allowed", ...x });
const local = createServer(async (req, res) => {
  if (req.url === "/fixture") {
    res.writeHead(200, {
      "Content-Type": "text/html",
      "Set-Cookie": "fixture_cookie=allowed; Path=/; HttpOnly; SameSite=Lax",
    });
    res.end('<video id="clip" muted playsinline controls></video>');
    return;
  }
  try {
    const response = await edge(
      new Request(base + req.url, { headers: req.headers, method: req.method }),
    );
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (e) {
    res.writeHead(500);
    res.end(String(e));
  }
});
await new Promise((resolve, reject) => {
  local.once("error", reject);
  local.listen(0, "127.0.0.1", resolve);
});
const url = "http://127.0.0.1:" + local.address().port + requestPath;
function ffmpeg(args) {
  return new Promise((resolve, reject) => {
    const cp = spawn(
      "ffmpeg",
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-headers",
        "Cookie: fixture_cookie=allowed\r\n",
        ...args,
      ],
      { stdio: ["ignore", "ignore", "pipe"] },
    );
    let err = "";
    cp.stderr.on("data", (x) => (err += x));
    cp.once("error", reject);
    cp.once("exit", (code) =>
      code === 0 ? resolve() : reject(new Error(err || String(code))),
    );
  });
}
try {
  const browser = await chromium.launch({
    executablePath: process.env.MEDIA_TEST_CHROMIUM || "/usr/bin/chromium",
    headless: true,
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();
    await page.goto(new URL("/fixture", url).href);
    await page.evaluate((source) => {
      document.querySelector("#clip").src = source;
    }, url);
    await page.waitForFunction(
      () => document.querySelector("#clip").readyState >= 2,
    );
    await page.evaluate(async () => {
      await document.querySelector("#clip").play();
    });
    await page.waitForFunction(
      () => document.querySelector("#clip").currentTime > 0.2,
    );
    await page.evaluate(() => {
      const v = document.querySelector("#clip");
      v.pause();
      v.currentTime = 1.5;
    });
    await page.waitForFunction(() => {
      const v = document.querySelector("#clip");
      return !v.seeking && v.currentTime >= 1.49 && v.readyState >= 2;
    });
    await page.evaluate(async () => {
      await document.querySelector("#clip").play();
    });
    await page.waitForFunction(
      () => document.querySelector("#clip").currentTime > 1.65,
    );
    await context.close();
  } finally {
    await browser.close();
  }
  await ffmpeg(["-i", url, "-f", "null", "-"]); // decode all real frames
  await ffmpeg(["-ss", "1.5", "-i", url, "-t", "0.5", "-f", "null", "-"]); // seek and decode
  let r = await fetch(url, { headers: headers({ Range: "bytes=10-19" }) });
  assert.equal(r.status, 206);
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), file.subarray(10, 20));
  assert.equal(r.headers.get("content-range"), `bytes 10-19/${file.length}`);
  assert.equal(r.headers.get("cache-control"), "private, no-store");
  const at = storageCalls;
  r = await fetch(url);
  assert.equal(r.status, 404);
  assert.equal(storageCalls, at);
  revokeAfterFetch = true;
  r = await fetch(url, { headers: headers({ Range: "bytes=0-9" }) });
  assert.equal(r.status, 404);
  assert.equal((await r.arrayBuffer()).byteLength, 0);
  assert.ok(auth >= 2 * storageCalls);
  console.log(
    JSON.stringify(
      {
        clipBytes: file.length,
        browserPlayedAndSought: true,
        decoded: true,
        seekDecoded: true,
        rangeExact: true,
        signedOutNoStorage: true,
        revocationAfterFetchNoBytes: true,
        metadataAuthorizationCalls: auth,
        metadataAuthorizationPayloadBytes: authResponseBytes,
        videoOriginReadCalls: storageCalls,
        videoOriginBytes: storageBytes,
        videoBytesFromAuthorizationService: 0,
      },
      null,
      2,
    ),
  );
} finally {
  await new Promise((resolve) => local.close(resolve));
}
