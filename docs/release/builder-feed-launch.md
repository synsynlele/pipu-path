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
