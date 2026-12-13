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

### One signed-in Student Work gallery (default off)

The student chooses **Share to Student Work** once. Eligible signed-in teens
and individually approved participants then see it in the shared gallery inside
Builder Feed. There are no codes, per-viewer approvals, school silos, or
public pages for these clips. A student can make it private or remove it.
One verified versioned guardian grant covers private drafts, video and the
described audience; it is not per post. Withdrawal, expiry, blocking, or
moderation stops new playback. Reapproval does not silently republish clips.
Private draft titles, profiles and raw storage locations are not shown in the
gallery. There are no comments, contact features, or student-clip discovery
outside Student Work in this release.

Only authorized participants can view, and only separately assigned reviewers
can open safety-review playback for a pending report. Reports hold the clip
immediately. Previously received material cannot be recalled. Before
enablement, establish the real age and guardian authority verification
process, a verified participant allowlist and named reviewer, consent intake
and withdrawal, and storage retention/orphan reconciliation. Verify Android
capture and playback, including revoked requests and Range traffic. Each
response is capped at 2 MiB; for Range responses, the service still reads
the bounded full object before slicing, so measure data usage on real phones
or prove bounded upstream Range separately before opening traffic.

### Private video byte-range and storage reconciliation gate

A disposable Storage proof checks the authenticated origin returns upstream
206, the requested eight bytes exactly, matching Content-Range and
Content-Length, and denial of identical guest requests. The application
forwards one validated Range to the approved Storage origin with server-only
credentials, denies malformed or ignored ranges without full-read fallback,
caps responses at 2 MiB, and rechecks current access before returning bytes.
The private object path, credentials, redirects and upstream headers are
never returned. Real Android playback/bandwidth still needs checking.

Before enrollment, add the student bucket to the existing **lease-bound**
privacy deletion path in both the storage batch and completion check: include
the exact owner-folder prefix in `student-project-clips`, including objects
with missing owner metadata. Do not report account deletion complete until
Storage confirms those objects were removed and the matching private
reservation records are cleared. Preserve protection for unresolved
safeguarding reports via explicit human review before purge; do not silently
delete report evidence as a background policy.

For interrupted clip retraction, keep playback denied from the recorded
removal time. A bounded service-only reconciliation should select only closed
or expired reservations after an agreed grace period, or verified orphaned
student objects; use the Storage API to remove physical data, not a direct
SQL deletion of Storage metadata. Verify absence before dropping a
reservation; failure remains retryable. Require a named operator and check
failed-delete retry, expired empty upload, missing owner metadata, complete
account erasure, and an unrelated valid clip staying intact. No reconciliation
worker or production schedule is enabled by this draft.

### One-time Student Work verification

No operator is provisioned by this migration. A separate scoped operator
must be explicitly assigned to the operator allowlist on their verified
individual account. Ordinary participants, adult Feed members and assigned
clip moderators do not inherit this authority. Operators do not review their
own requests or a guardian request they submitted. Another verified
operator is needed for those cases.

Linked parents and legal guardians request the versioned Student Work
scope through Guardian. Participants explicitly opt in on their own account
under Participant access. Guardian and participant intake switches independently
default closed; neither switch opens playback. The designated operator
verifies age, guardian authority/consent or participant identity/role through
the approved private process outside this interface before acting. Review
shows only bounded app handles and states, never an upload field, identity
document, address, email or telephone number. Approve, decline and revoke
write private opaque receipts; approved access expires and can be revoked
from the review queue. The requester can independently withdraw. Never
record evidence or identity documents in the app or chat.

Before initial participation, name the actual operator, agree the private
verification workflow and record retention, and verify cleanup and approved
device handling. Do not grant a general participant or viewer role on the basis
of a bearer invitation, school announcement or social media account.

### Student clip account erasure

The reviewed account-deletion worker now includes an exact owner-folder
fallback for `student-project-clips` in both the lease-bound storage batch
and the final absence check, even when object owner metadata is missing.
It uses the existing Storage API deletion step and clears only that
account’s clip reservations after confirming absence. Other owners’
assets are not swept. The original approval, claim, schema-review guard
and data-purge policies are unchanged.

The disposable Storage/Auth proof models the phase after a verified review and
database purge, then tests the exact worker hooks with two real synthetic
objects. It is not approval to run a full account erasure in production.
Pending safeguarding report handling and routine interrupted-upload/retraction
reconciliation still require a reviewed operational playbook before enrollment.
