# Protected media edge pilot (draft; not deployed)

Production snapshot f18cacc36d61784ce04b18a390db09ef08a25e9c: regular builder clips are already uploaded and delivered directly through Supabase; phone-side compression. The legacy student project route is different: byte relay through Vercel. This pilot addresses that route without changing access, youth policy, existing objects, or live traffic.

## Testable slice

- Vercel metadata-only POST reuses existing student clip access and service path RPCs; short-lived URL stays between trusted services. Endpoint disabled unless explicit flags and a secret are present. No student video bytes pass through that POST.
- Worker takes same-origin GET with existing cookie, asks metadata endpoint before reading storage, validates exact storage origin, path and body/range (2 MiB limit), asks again after reading and before returning bytes. Fails closed on revocation, unknown path, invalid range, cookie rotation, or rejection. No client bearer URL, public cache, widened access or cross-origin media endpoint.
- For the first isolated test, worker reads the existing synthetic Supabase storage bucket. R2 is the second stage; do not copy actual student files until deletion, erasure, moderation, revocation, retention and all lifecycle operations operate across both stores.
- `node --test infra/media-edge/*.test.mjs` runs nine deterministic tests with synthetic provider responses. No live HTTP, DB, secret, student object, or hosted Worker involved.
- Existing Next.js video route remains unchanged. No Worker route/config or flags are enabled, and no new service needs to be purchased.

## Required before any traffic change

1. Typecheck the new Next.js endpoint in an isolated checkout; test existing RPC and authenticated/unauthenticated/revoked/moderator identities in an isolated database, with harmless video only. Confirm storage signed URL delivers GET, 206 and 416 byte requests with exact headers; eliminate redundant read/signing work where possible without changing authorization.
2. Confirm the intended Cloudflare zone, private preview origin, exact same-origin test route and no Worker wildcard affecting other pages. Confirm the Worker can make the metadata-only request without looping. Use protected server-to-server secret, no secret or signed URL in logs. Verify session cookies and refresh behaviour: this draft denies rotation rather than guessing; test re-entry/long-idle and design a safe same-origin cookie flow if rotation is common. Configure bounded observability without logging user IDs, cookies, URLs or media contents.
3. Run full Android playback and seeking through the Worker; test a denied/revoked session during range fetch and explicitly confirm no Vercel media byte responses. Test unexpected origin, cached response after logout, content-type/size, interruption and rollback. Compare Vercel CPU per playback and edge request/CPU limits under equivalent synthetic activity. No claim of a measured savings yet.
4. R2 stage: on a private bucket with synthetic videos, add a canonical storage mapping, verified copy, access checks and deletion/erasure workflow. Preserve revocation even for someone with an older URL; protect private media from CDN caches. Test a public clip separately, then use a measured small migration with explicit approval and rollback. Keep Supabase auth/database. Existing private clips must not be made public.
5. Production switch only once approved and tested. The old Vercel byte route must then be closed or route to the verified edge path, including direct Vercel alias requests, rather than leave a bypass. Confirm no routing loop; rollback restores existing safe access rules. Do not enable now.

The Worker playback route and metadata authorization route must have different
prefixes: Cloudflare route patterns match query strings and require a trailing
wildcard. The proposed `/api/builder-feed/student-clip*` route must never match
`/api/builder-feed/media-edge-authorize`. No such Cloudflare route is configured
now.

A local real-media decoding check uses a synthetic three-second MP4:

```sh
ffmpeg -f lavfi -i testsrc2=size=160x120:rate=10 -t 3 -c:v libx264 -pix_fmt yuv420p -movflags +faststart /tmp/dummy.mp4
node infra/media-edge/playback-fixture.mjs /tmp/dummy.mp4
```

The harness uses a loopback HTTP server and the actual draft handler. It decodes
and seeks the dummy file, validates byte ranges and cache headers, and confirms
denial on sign-out and mid-request revocation. Metadata and storage services
are synthetic; the check does not validate Cloudflare networking, actual
Supabase signatures, identity cookies or real hosted CPU savings.

The fixture additionally uses a locally available headless Chromium via
`MEDIA_TEST_CHROMIUM=/path/to/chromium`, at a 390×844 phone viewport. With a
synthetic cookie it actually starts, seeks and resumes the MP4. The separate
codec check decodes the full file and selected range with FFmpeg. This is a
local rehearsal, not a physical Android or hosted session test.

### R2 adapter rehearsal (local only)

`r2-private-reader.mjs` is an unwired adapter for an isolated private R2
binding. It validates the object type, size, range and unchanged version/ETag
between metadata lookup and read. The protected handler still performs both
permission checks. It does not authorize an object migration.
`r2-emulator-fixture.mjs` uses Miniflare 4 (install in a disposable test
directory; no production dependency) with a new synthetic bucket and the
same dummy MP4. The local runtime used compatibility date 2026-08-06 because
that was the latest date accepted by its installed workerd binary. Use a
current compatibility date when preparing a real Worker. The test covers
full, bounded, suffix and open-ended ranges, unsatisfiable ranges, denied and
revoked synthetic sessions, and deleting only the exact fixture. The emulator
does not prove actual Cloudflare account storage, production sign-in, or
production deletion. Do not enable R2 billing automatically.
