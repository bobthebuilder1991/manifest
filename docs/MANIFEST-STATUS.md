# Manifest — completion report and roadmap

**Updated November 28, 2026. Target deadline: November 29, 2026.**

This is a functional first implementation, **not a claim that the complete requested platform is finished or hardware-certified**. There is no competing marketplace.

## Simulator and independent release verification — November 28

See the dedicated [simulator/local-demo guide](SIMULATOR-LOCAL-DEMO.md) and [machine-readable results](release-verification.json). This section supersedes earlier baseline-only independent-install evidence below; historical results remain dated to their original runs.

- Repaired the simulator harness to include the shared collection-query dependency. Added build-only and interactive-demo modes, host-platform native simulator selection, request timeouts, process cleanup, retained console/log/PNG evidence, RGBA lit-pixel checks and decoded-frame input comparison.
- Bounded rendering investigation: existing display, plain Xvfb and Xvfb with software rendering all built and started the official automation API, but returned **HTTP 500** for WebView snapshots with **`EGL_BAD_PARAMETER`**. **Zero simulator frames or input changes verified.** No further blind EGL retries or arbitrary system modifications were made. The guide provides a graphical-host reproduction path, not a claimed simulator pass.
- A new synthetic Clerk user generated **Inventory Check** through the UI and exported through Publish: **HTTP 200**, Package Ready true, Beta Tested false, Approved false. Downloaded source: **202,011 bytes / 21 entries**; package: **149,083 bytes**. Download completion was captured, but download HTTP-status events were not.
- The extracted source independently installed five packages, built, and packed with CLI 0.2.0 / SDK 0.0.16; the new **149,083-byte** `.ehpk` was byte-identical to the UI download and derived Even App floor **2.2.10**. All **14/14** required-file checks passed, copied query source matched, and a 12-pattern credential/cloud-data scan matched zero files.
- A real `node serve.mjs` process, launched with persistent background tooling, served the extracted app on port 5174. No browser interception was used. A fresh cookie-free browser added two records, passed matching/nonmatching search, reloaded with records and applied query intact, and cleared back to both records. No Manifest API or Clerk requests were observed. Browser bridge rejection code 1 remains **not** an Even connection.
- Workspace types, **36/36** runtime tests, **10** ordinary backend tests (**5** live opt-ins skipped), frontend/backend production builds and **3/3** read-only checks against a separate production-mode backend launch passed. The managed API workflow restarted cleanly; the public page was captured.
- Production readiness is **not fully established**: runtime `esbuild` is only a dev dependency; exports require source files/CLI WASM/native sharp/writable storage; release handles are process-local. Clean production-only install, production database/Clerk, actual static hosting/routing/TLS and autoscale behavior remain unchecked. No deployment was made.
- The new cloud app was removed (DELETE **204**, subsequent GET **404**); pre-existing apps were untouched. Test servers were stopped. Raw logs, archives and browser screenshots are retained under ignored `generated-artifacts/release-verification/`; no simulator/device screenshots exist for this run.

## Date, search and record-effect expansion — November 28

- Added strict real calendar dates and offset-bearing datetime fields, app-level validated IANA timezone, timezone-aware `today`, `overdue`, `upcoming` windows and explicit date comparisons. Date-only overdue excludes today; datetime overdue compares actual instants. Missing timezone defaults explicitly to UTC. Day boundaries use calendar dates rather than adding fixed 24-hour offsets across DST.
- Collection lists now support text search, combined structured filters, typed comparisons, stable enum value/label choices, reference selections, sorting and pagination. Query state is app-specific and persisted with records. Companion controls and standalone exports use the same query implementation. Existing saved definitions are not silently rewritten to add controls.
- Added generic `createRecord` effects for record-created/updated and foreground timer-completed events. Mappings are allowlisted literals, source record fields/ID, numeric blocks, today's date or current timestamp. Derived records use ordinary validation; source changes and derived records commit together and undo together. Derived creation never cascades. By default a rule creates once per source record; an explicit per-revision mode is available. Timer runs retain stable identities across pause/resume. A bounded 512-request receipt history prevents replay of recent explicitly identified actions.
- Edit validation preserves existing enum value identifiers as well as field types/IDs. Failed derived writes throw before persistence. No external-write capability is available to these rules.
- The full live integration run passed **15/15 tests**, including three new real-model dated apps (community-garden contacts, tool-shed inventory and volunteer tasks), persisted creation, a follow-up edit, saved-record and query-state reload, and an official package of the generated task app. These HTTP route tests inject a synthetic test identity; they are not Clerk browser-authentication evidence.
- Final regression checks passed **36/36 runtime tests**, workspace TypeScript checks and **10/10 ordinary backend tests** (the five opt-in live tests were skipped in that final ordinary run; they passed in the separate live run).
- A separate real Clerk-authenticated browser journey created a new synthetic-user contact app, added contacts using enum dropdowns, verified overdue/upcoming views, search plus combined filters, descending sorting, 5-per-page pagination, Clear and reload. A real Studio follow-up added Notes; all six record IDs and values and query state survived reload. No pre-existing user app was changed.
- That browser-generated app exported via Publish with HTTP 200; its authenticated package download returned **149,306 bytes**. Package Ready was true; Beta Tested and Approved were false. The extracted standalone bundle loaded in a fresh unauthenticated browser context and passed add/list, matching search and nonmatching search. The tester served the extracted files via browser request routing, not an independently running HTTP server; it did not test a physical device. Browser-only SDK startup returned rejection code 1, not a successful bridge connection.
- Export parity test executed the actual runtime files copied into the source archive and matched search/filter results and grouped undo with the companion runtime. The official CLI produced nonempty `.ehpk` files for the advanced fixture and real-model task app. This establishes build/pack results, not simulator or physical-device operation.
- Calendar authorization was checked without fetching event contents: Google returned HTTP 200, primary calendar present with a writable role. Manifest still reports `workspace_authorized_binding_required`. Per-user OAuth is not implemented. An HTTP test with a **mock provider** verified permission denial, zero writes before explicit confirmation, cross-user rejection, one confirmed write and consumed-token replay denial. No real Google Calendar write occurred.
- No existing user app was edited or given sample records in this expansion. New capabilities require an explicit Studio edit or newly generated definition.

## Conversational editing correction — November 28

The prior endpoint already fetched an owned app definition before generation. The confirmed defects were that a model-produced clarification could still ask for technical app details and be saved verbatim, and edits used the pre-generation runtime-record snapshot when committing. The latter could overwrite runtime actions saved while the model was working. Studio also sent its complete client conversation, which was redundant for edits and eventually hit the route's 20-message limit.

- Studio now sends only the selected app ID and edit prompt; owner identity comes from the authenticated server request.
- The edit service loads and validates the latest persisted definition before calling the model. Its authoritative context contains schema version, stable screen/block/collection/field identifiers, a capability registry and the definition. A bounded recent conversation comes from the database, not the caller. App/owner IDs, runtime records, tokens and provider secrets are not included in the model context.
- Existing assistant turns requesting internal app details are omitted from edit-generation history. Technical JSON/identifier requests in new model responses trigger repair rather than being presented as user-intent clarifications.
- Output must pass schema/layout checks and stable-identifier/type preservation. Legacy version-1 edits upgrade to version 2; unsafe identifier removal is rejected rather than silently orphaning the UI's existing data.
- Commits lock and reread the current owned row, reject a changed definition revision, migrate the latest records instead of the stale generation snapshot, preserve current permission grants/revocations, ensure a pre-edit definition checkpoint, and write the new definition/version atomically.
- Context-fetch failure returns a recoverable error before generation; missing/wrong-owner apps cannot be recreated through the edit endpoint. Failed output validation leaves the saved app unchanged.
- Migration tests also found and fixed truncation when copying several records to a renamed collection and missing field migration within an unchanged collection.
- The actual saved Court Ledger had eight screens and 31 blocks, nearly filling Manifest's former 32-block limit. A signed-in copy test showed generation could then save collection metadata without entry forms. The runtime now supports up to 16 screens (unchanged per-screen limits), and edits adding a collection must include a bound record form and list or be repaired/rejected. This was a Manifest capacity/completeness problem, not a G2 SDK limit.

Verification: **24/24 runtime tests**, **12/12 live API/integration tests** on the expanded runtime and edit checks. Workspace TypeScript checks passed. Live tests called the real model through the Studio compose route against persisted legacy test apps, including the exact Court Ledger expansion prompt and an unrelated kiln-batch app; they also covered database reload and a follow-up edit. Route tests inject a test identity and are **not** a substitute for a real Clerk-authenticated browser run.

Separately, a real Clerk-authenticated browser test used an exact private copy of the user's saved schema-version-1 Court Ledger definition with new test-only data. It verified reload, the expansion request, follow-up edit (HTTP 200, `edited`), reload persistence, rollback (HTTP 200) and a missing-app recoverable error (HTTP 404, no new app created). The first expansion completed and persisted, but the browser notebook reset before its response/status could be captured; no first-response screenshot is claimed.

After fixing the capacity gap, a focused rerun on a fresh copy captured the exact expansion request as `{prompt, appId}` and response **HTTP 200 / `edited`**, schema version 2, with no clarification questions. The result had 12 screens and 44 blocks, retaining all eight original screens, all 31 original block IDs/types, the seeded 5–1 score and timer state. Some navigation targets and rate operations intentionally changed; not every block configuration was unchanged. Both new collections had usable bound record forms and lists. In the browser, creating a player at four fouls, editing to five, seeing the foreground warning, and Undo back to four with the warning cleared all passed. A completed-game record was created through its form and survived reload. Historical win percentages derived from records showed 100%/0% after entering the expected winner value.

Earlier generation/UI finding: the generated winner field was free text while its aggregate filter required the exact value `Team A`; entering `A` silently yielded 0%. Stable enum choices and validated enum filters now exist for new definitions/explicit edits; that earlier saved app has not been silently converted. Per-minute blocks referenced the existing game clock, and rates have runtime unit coverage, but a non-zero live rate was not exercised in that browser rerun. Neither copy test changed the original app: its full-row hash and version matched before/after; both temporary test copies and their version rows were removed.

## Implemented

- Responsive React/TypeScript companion with brand marks, public introduction, onboarding, creation dashboard, searchable app library, favorites, duplication, Studio, permissions, publishing, settings and shared-definition previews.
- Brand tokens now match the requested lowercase `manifest` wordmark, M-signal mark, Obsidian `#0B1010`, Manifest Green `#83F6A3`, Cloud White `#F4F7F5`, Slate `#697C76`, Inter and JetBrains Mono.
- Clerk authentication and protected, owner-scoped Node/Express endpoints. Private endpoints return 401 when signed out. The homepage remains public.
- PostgreSQL app definitions, runtime records, immutable definition versions, conversation history, revocable share links and one-use external-write confirmations.
- Real OpenAI-backed conversational creation for novel prompts, clarification responses, structured schema generation, HUD-budget validation and up to two repair attempts after an invalid output. No prompt-to-demo lookup or generated code execution.
- Conversational edits, optimistic concurrency for definition revisions and rollback that creates a new definition version without overwriting records.
- Capability-based runtime: legacy definitions plus schema v2 generic collections (text/number/boolean/date/datetime/enum/relation fields), persistent record CRUD, search/filter/sort/pagination, relationship validation, dynamic forms and lists, safe derived calculations and grouped aggregates, conditional rules, foreground timer events, action history/undo and explicit schema/data migrations. No generated executable code.
- Generic runtime bounds: up to 12 collections, 500 records per collection, 32 event rules, 16 screens and 4 blocks per screen. Queries page up to 50 rows. Record rules create on-screen warnings or validated records; they are not push, audio or background notifications. Derived writes do not cascade.
- Scoring-rate calculations can use any numeric source and a declared timer. Court Ledger tests cover separate team rates, 5–1 scoreboard output, manually entered game records, grouped win percentages, player-specific foul counts and a five-foul warning. These are schema/runtime capabilities, not basketball-specific branches. Generic completion effects can now create history when explicitly configured; existing saved apps have not been silently given new rules.
- Browser local-only runtime mode, explicitly not synced. Standalone exports run locally and retain app-local records without a Manifest account.
- Consent-based browser and official Even SDK (G2 or host-phone source) dictation into editable text, bounded PCM/WAV capture, cancel/navigation cleanup, permission/error states and typed fallback. See [audio verification](AUDIO-VERIFICATION.md) for fixture, signed-in browser and real transcription evidence. This is not streaming spoken conversation; physical G2 microphone capture remains unverified.
- Readable green 576 × 288 HUD approximation. Explicitly labeled browser preview, not the official simulator or hardware.
- Official SDK bridge adapter: waits for bridge readiness, startup text container, text updates and documented G2/R1 shared gestures. Swipe focuses controls and moves screens; press activates counters, timers, checklist items and navigation. Forms are edited on the phone/browser. Root double press requests the system exit-confirmation dialog.
- Personal Google Calendar OAuth with owner-isolated encrypted tokens, one-use state/PKCE, per-app declared and explicitly granted permissions, and exact-payload, account-bound confirmations. Workspace connector access is disabled. Required OAuth configuration is currently absent, so live authorization/read remains unverified; no real event was created. See [Calendar authorization](CALENDAR-OAUTH.md).
- Private unlisted bearer links expose definitions only; authenticated remix and duplication start with initial state, not copied private records. Anyone who has a share link can view the definition until it is revoked.
- Manifest Publish creates independent source, official `app.json`, 24 × 24 transparent icon with aligned 2 × 2 opaque #F4F4F4 groups, listing metadata with a review-required tagline draft, browser-derived PNG previews, README, privacy/permissions disclosure, release notes and a release-stage/test report. It compiles the trusted runtime and invokes the official CLI to create `.ehpk`.
- Releases explicitly track **Package Ready**, **Beta Tested** and **Approved for Publication** separately. Package generation sets only Package Ready; beta requires real hardware testing and public approval requires the owner's action in Even Hub.
- Calendar-dependent standalone exports are deliberately blocked rather than incorrectly packaged as self-contained apps.
- Guided official simulator/device testing, private-build upload and developer-portal submission instructions. No Even Hub account login, upload, store submission or publication was performed.

## Official constraints checked

Official documentation consulted:

- https://hub.evenrealities.com/docs/get-started/overview
- https://hub.evenrealities.com/docs/get-started/quickstart/first-app
- https://hub.evenrealities.com/docs/build/device-apis
- https://hub.evenrealities.com/docs/ship/packaging
- https://hub.evenrealities.com/docs/cli/
- https://hub.evenrealities.com/docs/cli/project
- https://hub.evenrealities.com/docs/test/simulator
- https://hub.evenrealities.com/docs/test
- https://hub.evenrealities.com/docs/cli/builds
- https://hub.evenrealities.com/docs/cli/apps
- https://hub.evenrealities.com/docs/cli/index
- https://github.com/even-realities/evenhub-templates
- https://github.com/even-realities/everything-evenhub

The actual installed packages are SDK **0.0.16**, CLI **0.2.0** and official simulator **0.9.5**, newer than several documentation examples. The official packer derived minimum Even App **2.2.10** for that SDK.

- Apps execute on the phone, not on the glasses.
- Display: 576 × 288 pixels, monochrome green at 16 brightness levels.
- No glasses speaker or camera. This build does not invent audio output.
- G2/R1 share documented touch event types. Event value zero can arrive as undefined in the SDK.
- Only one event-capturing container is used.
- Root exit uses the documented system confirmation.
- The installed SDK exposes a four-microphone G2 audio input path (16 kHz, mono, signed 16-bit little-endian PCM with `g2-microphone` permission). Manifest now uses that official bridge for consent-based authoring dictation; browser recording remains a separate selectable source. SDK-event fixtures do not establish physical capture. The G2 has no camera or speaker.
- The SDK also exposes documented touch/IMU/audio APIs. Do not attribute Manifest runtime restrictions to G2 hardware unless the official device API says so.
- The official simulator is not a hardware emulator and cannot verify BLE timing, physical readability or full device lifecycle behavior.
- Current official CLI requires an app manifest and package ID for packing. Store tagline/description are listing metadata supplied to CLI/portal flows; the export keeps them in `app-listing.json` rather than inventing unsupported `app.json` fields.

## Verification evidence

| Check | Result |
|---|---|
| Shared libraries and API client generation | Passed |
| Backend TypeScript check | Passed |
| Frontend TypeScript check | Passed |
| Runtime unit tests | **36 passed** |
| Browser local-storage tests | **1 passed** for persistence and app isolation; reconnect sync is not implemented |
| Backend/data/AI/connector/export integration checks | **15/15 passed** with live integrations enabled; ordinary run is 10 passed + 5 opt-in skipped |
| Novel prompts | Real LLM generated valid schema v2 definitions for tide-pool survey, pottery-glaze calculator, Court Ledger, inventory/habit tools, and new dated contact, inventory and task apps |
| Persistent edits and rollback | Generic collection records and undo history survived conversational edits and rollback; stale edits were rejected |
| Ownership and Calendar policy | Wrong app owner rejected; missing/wrong Calendar owner binding rejected |
| Google Calendar connector | Calendar-list metadata returned HTTP 200 and a writable primary-calendar role; event contents were not fetched. Owner binding still required; not per-user OAuth |
| Calendar external writes | **Not executed**; no event was created during verification |
| Export contents | Schema v2 definition/source, 24 × 24 icon pixel rules, listing metadata, previews, disclosures, release stages and generic compiled runtime checked; no user records in definition |
| Official `.ehpk` generation | Passed with SDK pinned; new date/search browser-generated contact app downloaded as **149,306 bytes**; advanced fixture and real-model task app also packed |
| Independent dependency install | Latest signed-in UI-generated inventory export installed its own five npm packages, without workspace dependency symlinks |
| Independent build and pack | Latest source built and packed independently (**149,083 bytes**, byte-identical to its downloaded package), then ran on its actual provided HTTP server without a Manifest session; add/list/search/reload passed |
| Unauthenticated private API access | Apps and compose returned **401** |
| Public API | Status and example prompts returned **200** |
| Browser appearance | Updated public homepage inspected at 1440 × 1000; no browser console errors on the fresh capture |
| Signed-in Studio edit journey | Passed edit/reload/follow-up/rollback on private copies of the actual legacy definition; captured 200/edited, record forms, history reload, five-foul warning and Undo. Original unchanged. Free-text winner matching remains fragile; live non-zero rate not exercised. |
| Dictation authoring journey | Signed-in consent/cancel/edit/navigation journey passed with browser capture/provider fixtures; real authenticated public speech upload returned HTTP 200 through OpenAI. No physical microphone capture claimed. See audio verification for the corrected error-path finding. |
| Official simulator | **Environment blocked**: current harness compiles including shared query source; existing display, Xvfb and software rendering all failed native WebView snapshots with HTTP 500 / EGL_BAD_PARAMETER. Zero verified simulator frames/input changes. See local-demo guide. |
| Production build / local launch | Both builds and 3 read-only production-mode HTTP assertions passed; clean production install, deployed routing and production credentials/data remain unchecked. Runtime dependency/storage gaps documented. |
| Physical G2 / R1 | **Not tested** |
| Even Hub upload/submission/publication | **Not performed** |

The 15 live integration tests cover the earlier owner binding, persistence, edits/rollback, app isolation, legacy/context safeguards, real-model legacy edits and five novel prompts, plus Calendar HTTP confirmation/permission checks with a mock provider, executed date/search/event export parity, and three real-model dated app creation/edit/reload flows. Calendar read verification fetches metadata only; no real event write is claimed. The 36 runtime tests also cover invalid dates, DST/local midnight, instant comparisons, stable choices/references, combined queries, pagination, event-created history, per-revision idempotency, grouped undo, timer pause/resume identity, non-cascading effects and app/edit isolation. Local-only storage reload does not establish conflict-aware server synchronization.

Test fixture apps were removed after verification. They were not inserted into a user's library or presented as real user data.

## Blockers and honest limitations

### Calendar OAuth configuration — builder setup needed

The Replit-connected Google account is a **builder connection**, never a Manifest user's implicit Calendar. The old `MANIFEST_CALENDAR_OWNER_ID` binding has been removed from user access. Each signed-in user must authorize their own account through the dedicated Google OAuth client.

Configure the Google OAuth client, exact HTTPS callback and independent encryption secret as described in [Calendar OAuth setup](CALENDAR-OAUTH.md), then authorize your own account in Settings. Missing configuration produces an explicit blocker, not fake data. The mock-backed tests pass for isolation, callbacks, refresh/revocation and one-use confirmations; earlier workspace-owner tests described above are historical, not evidence of per-user live authorization. No real event may be created without separately confirming its exact details.

### Publishing is not store approval

Official packaging was verified. The source is independently buildable for offline capabilities. This does not establish firmware compatibility, real-device correctness or store acceptance.

Included PNGs are **browser text approximations**, not official simulator or glasses framebuffer screenshots. Capture accurate simulator/device images before preparing the final store listing. Do not advertise the package as hardware-tested.

Exports are temporary authenticated downloads, valid for about one hour in the running server; regenerating is required after a server restart. They are not a permanent release archive.

### Voice and offline scope

Voice creation means consent-based browser or official SDK dictation followed by editable, reviewed text generation. The SDK capture adapter is fixture-tested, not physical-device verified. Real-time spoken turn-taking and conversational app switching on hardware are unfinished. The UI does not use browser speech synthesis.

Standalone functions run offline once installed. The web companion's local-only mode is not a service-worker-backed offline application, has no background sync, and requires a loaded/cached definition. Timers do not generate background alarms.

### Runtime scope versus device scope

The SDK bridge API is present and TypeScript-checked, but the official simulator attempts did not reach a rendered app in this container. This does not prove the SDK or hardware cannot support the interaction. Manifest now has a consent-based G2 microphone capture/STT adapter, with fixtures rather than physical capture evidence. It has no background rule scheduler, remote notification channel, or standalone Calendar authorization. Foreground rules support warnings and validated non-cascading record creation; existing saved apps require explicit edits to configure new effects. The five-foul rule is an on-screen warning while the app is running; no background notification is promised.

Standalone export now includes the same trusted runtime source for collections, record CRUD, aggregates, event warnings, undo and calculations. The generic export integration test checks the compiled app and successful official package output. This is runtime/export coverage, **not** official-simulator parity or hardware verification.

## Deadline-prioritized roadmap

### P0 — validate the real user journey before submission

1. Bind the builder's Calendar account after sign-in.
2. Exercise signed-in creation, clarifications, editing, reload persistence, versions, rollback, sharing/revocation/remix and export through the actual UI.
3. Verify microphone capture and dictation in supported desktop/mobile browsers.
4. Run the official simulator against representative generated apps; record rendering, gestures, exit-dialog and error evidence.
5. Test those same apps on physical G2 and R1, including offline launch, timer behavior when the phone locks, form companion behavior, navigation and readability.
6. Capture actual simulator/device screenshots, prepare the final privacy policy/store listing, and have the owner authorize upload and portal submission.

### P1 — complete portable Calendar and voice-first hardware creation

1. End-user-owned Google OAuth with secure per-user token storage, revocation and account isolation.
2. Portable server authorization for Calendar-dependent exports; do not bundle workspace tokens or reuse another user's authorization.
3. Calendar event editing/deletion and full paging UI with confirmation/audit behavior. Currently only reads and event creation are implemented.
4. Extend the implemented foreground record effects only as real use cases require; background execution, cascades and external writes are intentionally not enabled.
5. Verify the implemented consent-based G2 microphone dictation on physical hardware; hardware-specific conversational state remains future work.
6. Voice-driven app switching and genuine multi-turn spoken planning; no simulated microphone or speaker behavior.
7. End-to-end authenticated browser regression tests for all critical creation-to-export paths.

### P2 — integrations and operational hardening

1. Add provider adapters and real OAuth/data contracts for Gmail, Outlook and Notion; add an explicitly chosen weather service. None currently presents fake live data.
2. Durable release storage, artifact retention/cleanup, export job queue and real progress reporting for long builds.
3. Service-worker-supported companion offline launch and explicit conflict-aware data synchronization.
4. Long-running/bounded arithmetic and layout fuzzing, cross-version data compatibility tests, adversarial prompt testing and broader integration-write failure tests.
5. Per-account generation budgets, broader abuse/rate controls, account deletion/data retention flows, accessibility audit and production operations checks.
6. Better permission-request planning and automatic recovery after revoked integrations without silent fallbacks.

## Reproducing checks

```sh
pnpm run typecheck
pnpm --filter @workspace/manifest-runtime test
pnpm --filter @workspace/manifest run test:storage
pnpm --filter @workspace/api-server test
# Builds current simulator fixture including shared query dependency; no graphics:
pnpm --filter @workspace/api-server run test:simulator:build
# Requires a working graphical/EGL environment; captures or fails honestly:
pnpm --filter @workspace/api-server run test:simulator
# Explicit headless/software attempt (not guaranteed on this runner):
pnpm --filter @workspace/api-server run test:simulator --xvfb --software
# After both production builds, read-only local launch (no deployment):
pnpm --filter @workspace/api-server run test:production
# Opt-in calls to the real AI provider and authorized read-only Calendar endpoint:
RUN_LIVE_INTEGRATION_TESTS=1 pnpm --filter @workspace/api-server test
```

Backend integration tests use isolated fixture owners, delete their app rows afterwards and never perform a Google Calendar write. Live AI checks use billed AI integration calls.
