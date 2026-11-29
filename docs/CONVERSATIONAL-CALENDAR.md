# Conversational Calendar execution

## Root cause and implementation

The hosted runtime planner explicitly instructed the model to return `unsupported`
for Calendar. Its validated step vocabulary and executor also had no external
Calendar operations. Personal OAuth and the manual panel working did not enable
conversational tools.

Hosted runtime plans now support `calendarRead` and `calendarCreate`. They use
the same owner-scoped Calendar service and one-use confirmation records as the
manual panel. No generated app definition or existing user record was rewritten.
Explicit Calendar tab grants are optional hosted capabilities for any app,
including older definitions without Calendar screens or declared permissions.
OAuth alone is not a grant.

The server supplies current configuration/connection booleans, app grants,
current UTC time and the browser's IANA timezone to planning. No OAuth tokens,
account email or existing event contents are included in model context.
The original command still goes through the normal bounded planner repair.

Before writing, the UI displays title, civil date, start/end, timezone, and target
primary Google Calendar. Local appointment times are resolved deterministically;
invalid dates, DST gaps/folds, reversed intervals and unsupported timezones are
rejected or clarified. The server, not a model-written label, validates details.

Creation is limited to one event per reviewed command. Confirmation is bound to
owner, app, definition version, Google connection generation and expiry. Cancel
invalidates the pending confirmation. Concurrent confirms/replays cannot write
twice. A stable Google event ID and consumed attempt state prevent automatic
retries after ambiguous provider outcomes. Records and grants are checked again
at execution. App mutations cannot be combined atomically with Google writes;
the planner must clarify ordering rather than pretend they share a transaction.

Reads return actual provider results, including explicit no-match and truncated
page notices. A requested read following a create runs after the write. The
companion invalidates Calendar queries after execution. Only the primary Calendar,
event reads and event creation are supported: no attendees, updates, deletions or
secondary Calendar selection. App Undo cannot undo a Google Calendar event.

## HUD privacy

Calendar results remain ephemeral and opt-in, never copied into app records.
**Show Calendar result on glasses** now opens a typed, interactive agenda or a
verified creation confirmation. Up/down selects, click opens complete paginated
details, and an explicit Close returns to the unchanged app. Inactivity clears
after 60 seconds; active navigation renews idle time within a five-minute cap.
OS double-press behavior remains preserved. See
`docs/SEMANTIC-HUD-AGENDA.md` for the current implementation and fresh evidence.

The current overlay uses the existing official SDK image path with paginated
native-text fallback. The owner observed the older cramped text overlay; the new
agenda/confirmation still requires native retesting. Standalone Calendar
authorization remains unsupported; exports explicitly reject Calendar commands
rather than silently skipping them. The verification below is the earlier
baseline, superseded for the HUD by the linked semantic-HUD report.

## Verification recorded for this change

- `pnpm --filter @workspace/manifest-runtime test`: **105 passed, 0 failed**.
  Seven new Calendar cases cover appointment conversion, DST ambiguity, invalid
  ranges, legacy compatibility, mandatory confirmation, standalone rejection,
  mixed-mutation boundaries and bounded HUD rendering.
- `pnpm --filter @workspace/api-server test`: **26 passed, 0 failed, 5 skipped**.
  Three new test-authenticated HTTP integration cases (injected Clerk test
  identities, not a real signed-in browser) exercise the actual generated
  request/response schemas, planner fixture completion, owner isolation, explicit
  grant denial, exact UTC conversion, reviewed creation/read, cancellation,
  concurrent replay, revoked permissions, disconnected/configuration failure and
  provider transport failure. They use disposable development apps and mock
  Google OAuth/provider responses, never the owner's Google account.
  Existing independent runtime builds and official `.ehpk` packaging passed.
- `node artifacts/api-server/calendar-command-ui-test.mjs`: **4 passed** (one
  parent and three React DOM scenarios), **0 failed**. Real component handlers
  with mocked HTTP hooks verify full review details, current connected status,
  double-confirm suppression, query invalidation, cancellation and opt-in HUD.
  This is not an Android/browser or native simulator test.
- Shared libraries, backend and frontend typechecks passed.
- Frontend production build passed with the artifact's required `PORT=22357`
  and `BASE_PATH=/`. Existing bundle-size/sourcemap warnings remain nonfatal.
- API workflow production bundle built and the development server restarted.
  The frontend restarted successfully. A 412-pixel screenshot verified the
  unauthenticated app loads; it did not exercise signed-in Studio.

Live-provider opt-in tests were not enabled. No new live LLM interpretation or
Google write was performed for this repair. The user's reported successful
personal OAuth and event read are separate from the automated fixture evidence.
An initial test run caught a missing source dependency in exports; it was added
and the corrected independent export/official packaging tests passed. A DOM test
harness initially used the wrong JSX mode; it was corrected before the pass above.

## Native and production retest

This change is local; no automatic publish was performed.

1. Publish the updated frontend and API together, then reload the published site.
2. In Settings, confirm your personal Calendar is connected.
3. In an app's Calendar tab, explicitly enable `calendar.write`; enable
   `calendar.read` only if you also want to request event reads.
4. In **Use this app by talking or typing**, submit:
   “Schedule a 15-minute meeting tomorrow at 10 AM called Manifest Demo Test on my
   Google Calendar.”
5. Check the actual next-day date, 10:00–10:15, your timezone, title and primary
   Calendar in the review. **Cancel first** and confirm no event was created.
6. Submit again only if you want a real test appointment. Confirm once.
   Verify the actual result and check Google Calendar; do not repeat scheduling
   after an ambiguous failure without checking Google.
7. Request an event read, review/run, and then explicitly select **Show Calendar
   result on glasses** while connected to the Windows official simulator.
   Confirm readable output, no default disclosure, dismissal without changing an
   app control, timeout clearing, navigation, and preserved OS double press.
8. Physical G2 capture/display and this native Calendar workflow remain unverified.
