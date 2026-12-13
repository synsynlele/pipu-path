# PipuPath Builder Feed release gates

PipuPath is for individual builders, not school accounts or school feeds. The project defence is a use of the app, not a separate workspace. Do not build school-based enrolment or visibility into Builder Feed. The target is a single shared feed where a builder can choose to publish work and people can find it without an invitation from a school.

The owner-only design preview uses sample data. It is not a posting destination. The current app draft admits explicitly enrolled adults for testing only; that is not the launch design.

## Prove posting and playback

- Verify the test deployment points to an isolated database that does not serve the live app. Never assume the project name or environment title proves isolation.
- With disposable individual adult test accounts, upload non-identifying demo footage via Gallery and Camera. Verify playback from a second account after a reload and test author removal. Never use student footage for smoke tests.
- Verify reporting reaches a named moderation owner, blocking hides profiles and interactions as intended, and removal prevents playback and discovery. Retest search, profile grids, reposts, and direct clip links when visibility changes.

## Open sharing to individual builders

- Default new projects to private until the owner chooses to post. Posting or declining to post must not affect project defence. Under-18 account access and permission to publish identifiable media publicly are separate. Do not treat general account, AI or school consent as permission to publish elsewhere.
- Offer project-only footage that shows what was built without faces, names, school identifiers, location details or contact details. Use purpose-specific, verifiable permission for public posting by minors where required, with an easy undo or removal route.
- Before public discovery, verify media access and URL expiry, reporting and staffed moderation, and audience boundaries. Never enable student uploads or advertise the target date as a verified launch until those checks pass.

## Keep delivery light

- Upload straight to the private media bucket, not through app functions or into database rows. Pilot upload limit: 6 MiB per clip and five daily reservations per account.
- Fetch eight feed entries per page; request playback links in a batch. Only the visible feed clip plays and feed videos do not preload. Profile grids may download thumbnail metadata from storage, not the database.
- Don't load feed media in Search or Activity. Count a signed-in viewer once per clip and skip a write when their view is already recorded. Don't poll for views or Activity.
- Before wider rollout, measure database read/write time, playback data transfer, storage growth and error rates from staging and a small initial cohort. Investigate a spike before widening the rollout.

## Repeatable browser acceptance check

The opt-in test `tests/e2e/builder-feed-pilot.spec.ts` covers an MP4 or WebM upload via Gallery, playback by a second signed-in account after reload, reporting, and removal. Set `E2E_BUILDER_BASE`, `E2E_BUILDER_CLIP`, the disposable `E2E_BUILDER_OWNER_EMAIL` / `E2E_BUILDER_OWNER_PASSWORD` and `E2E_BUILDER_VIEWER_EMAIL` / `E2E_BUILDER_VIEWER_PASSWORD`. Set `E2E_BUILDER_ISOLATED_CONFIRMED=yes` only after independently verifying the host and database are isolated. It skips rather than silently targeting production or using a personal account. Physical camera capture is a separate check.

Builder Feed moderators are individually authorised in the private allowlist; there is no school role and the route is closed to other accounts. Test `/builder-feed/moderation` with an assigned reviewer and a synthetic report. Hiding a clip removes its feed listing and blocks fresh other-account playback links; also verify separately that previously issued links expire and media is cleaned up. A named reviewer, actual hosted upload/playback proof, and privacy and reporting checks remain release gates.

## Student project drafts (default-off development slice)

`student_project_settings` is closed on a fresh database. This slice adds private
text notes only. It does not upload clips, distribute any note, create a student
profile or grant access to adult Feed features. No existing guardian approval is
a draft approval. Do not enable either switch in production without an approved
verification process, a responsible operator, and isolated proof. Guest,
adult Feed and Real Quests cannot read these notes.

A parent or legal guardian uses their existing linked account and requests
permission for the versioned private-draft purpose. An authorised operator may
record an opaque verification receipt and expiration only after separately
checking youth age, guardian authority and scope; never upload identity
documents or add them to chat. Withdrawal removes draft access without
stopping owner deletion. Review receipt and verified time are not returned to
the browser. Implement the separate consent, upload, audience and moderation
checks before any student broadcasting or peer distribution.

### Private project clip follow-up (also default off)

The stacked draft uses a separate private bucket, caps clips at 2 MiB, and
offers Gallery/Camera file inputs for a one-minute, silent copy prepared on
the phone. The camera and compressor need physical-device testing. A separate,
verified private-video permission is required in addition to the text draft
approval; do not reuse the text notice. A reviewer intake procedure for video,
and an owner for storage cleanup, are still required.

Storage does not let clients mint playback links. The same-origin owner-only
route rechecks permission before returning bytes and after reading from storage.
Removing a clip first closes playback, then attempts object cleanup; failed
cleanup hides playback and allows owner retry. Before opening access, reconcile
orphaned objects/reservations from interrupted uploads and deleted accounts and
verify clean handling of withdrawal, retention and erasure. Client compression
is not a server-side guarantee that submitted media is non-identifying. No
peer sharing, public visibility, discovery, or messaging is enabled.

### Explicit peer invitations (default off)

A recipient with separate, verified approval for peer sharing generates a
one-use code. They give it to a builder they know. The sender can choose only
the account that issued that code, without searching a directory. The recipient
accepts on their own account before playback. The code expires in 30 minutes;
it is not a viewer token. Both parties can remove a grant. Guardian withdrawal,
permission expiry, blocking, deletion, and report hold all deny new playback.
Renewing consent or replacing the clip does not reactivate old grants.

The existing authenticated moderation page receives a separate queue of held
clips, with no reporter identity. Only assigned reviewers can open temporary
safety-review playback for a pending report, and only while the author retains
the verified peer-sharing permission and the clip exists. Dismiss or keep the
clip hidden. No contact, open-web sharing, searchable student identity, or
general adult-feed propagation. Neither an authenticated playback URL nor an
invite identifier authorises another account.

Before enablement, assign staff for verification and timely report review,
establish the actual age/authority verification and separate informed,
revocable peer-sharing intake, confirm retention and orphan cleanup, and
test physical Android Camera/Gallery plus revoked/back-navigation playback.
Each video response is capped at 2 MiB; Range responses currently read the
bounded full object in the service before slicing. Measure repeated ranges
on representative phones before any peer traffic, or use bounded upstream
ranges in a separate change. Already received bytes cannot be recalled.
