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

## Reviewed youth viewing release gate

This preview is disabled by default and is not an upload or social pilot. The only media is a first-party synthetic example. It does not pull from the public or signed-in upload feed. The two response choices open local guidance and do not transmit or persist identifiable feedback.

Before opening:

1. Confirm the privacy notice, intake and withdrawal procedure with the accountable operator. Tell the guardian this permission is only for a reviewed video and links to existing Quests, not for publishing or networking.
2. Verify the young person's age and the consenting adult's authority outside the app, using the authorised private process. A general guardian link, email, school relationship or on-device declaration alone is not proof. Do not store identity documents in Feed or chat.
3. Obtain explicit, informed agreement to this particular viewing pilot. Keep only the necessary evidence receipt in the restricted operator system. An authorised database operator can record the verified time and expiry against the already linked guardian request. There is no applicant intake or administrator approval screen in this draft. Keep the switch off until an accountable operator has a verified case and can handle withdrawal requests.
4. On a withdrawal, record revocation on the dedicated permission immediately. Revoking the underlying guardian request also closes access; either revocation takes effect on the next authenticated media request. Close the switch to stop the pilot as a whole. Neither the permission nor this switch allows posting, profiles, comments, messaging or likes.

### Separate request and withdrawal draft

Use the existing signed-in `/guardian` page: it shows only pre-linked, eligible Builders. Open intake only after the verification process is ready. Explicit agreement creates a pending request, not access. A confirmed linked guardian can withdraw the request or approval even after intake closes.

Before recording approval, the designated operator verifies age, guardian authority and the current request with the approved private process. Generate an opaque UUID for that verification event in the restricted record system; do not enter an identity number, contact details, evidence documents, or URLs in Feed. With an authorised database operator, record the receipt UUID, review time, and an expiry only against the current still-pending request. Match the specific linked guardian record, confirm the request has not already been withdrawn or replaced, and complete this check and write in one transaction. The public video permission is separate and is not granted by this process. The draft has no officer account or approval interface; do not open intake until an accountable person and procedure are confirmed.
