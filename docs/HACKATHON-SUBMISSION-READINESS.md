# Heads Up Hackathon — Submission Readiness

> Historical report, superseded on November 29 by
> [FINAL-SUBMISSION.md](FINAL-SUBMISSION.md). The old claims below about absent
> public source, deployment and unconfigured Calendar are no longer current.
> Retained only as dated verification history; do not use its old checklist.

**Official source checked:** [DoraHacks event page](https://dorahacks.io/hackathon/even-realities/detail), [track descriptions](https://dorahacks.io/hackathon/even-realities/tracks), and Even Hub [test modes](https://hub.evenrealities.com/docs/test/), [CLI builds](https://hub.evenrealities.com/docs/cli/builds), [CLI apps](https://hub.evenrealities.com/docs/cli/apps), [CLI overview](https://hub.evenrealities.com/docs/cli/index).

The event page lists the deadline as **November 29, 2026 at 23:59 Dubai time (UTC+4)**. The page's UTC−5 timeline shows the equivalent 14:59 time. Submit through the event page; no submission action has been taken.

## Required submission items

| Requirement | Status | Evidence / remaining action |
|---|---|---|
| Public GitHub, GitLab or Bitbucket repository | **BLOCKED** | Current Git remotes are internal Replit remotes, not a public source repository. Publish the source to an account-controlled public repository and confirm access. |
| Source license | **PASS locally** | Owner-approved MIT `LICENSE` with 2026 Todd Sheridan attribution is included; no public repository has been created or pushed. |
| Repository README with setup instructions | **PASS locally** | Root `README.md` now documents setup, tests, limits and official references. It still needs to be pushed with the public repo. |
| Demo video, at most 3 minutes, running in official simulator or on G2 | **BLOCKED** | No video exists in the workspace. Official simulator rendered 0 frames in this environment; no physical G2 is available. Record on a working graphical simulator host or real G2. A browser HUD preview is not valid evidence for this requirement. |
| Short project description: problem, users, operation and track | **DRAFT READY; TRACK FIT OPEN** | Draft appears below. AI Assistants & Work is proposed, but the current G2 runtime does not make a verified direct request to a listed track service. Confirm core integration/track fit before submitting. |
| Team registration (1–4 people; one team per person) | **UNVERIFIED** | Account/team registration is not accessible from this workspace. Confirm team membership on DoraHacks. |
| In-event submission | **NOT DONE** | The owner must submit on the official event page before the deadline. |
| Packaged `.ehpk` | **OPTIONAL; TWO PACKAGES READY** | Saved Court Ledger and Inventory Check were officially packed in this pass. Inventory Check source independently installed, built and repacked to identical bytes. ConnectIQ is blocked by its Calendar permissions. Verify the final demo package on the graphical simulator before calling it demo-ready. |

## Official project constraints and judging

- Build a web app (HTML/CSS/JavaScript/TypeScript) that runs in the Even Realities phone app WebView and talks to glasses over Bluetooth through the Even Hub SDK.
- G2 is 576×288 monochrome green per eye. Microphone, glasses touch and R1 are inputs; no camera or speaker is available.
- Only one app is on-screen at a time. No background/pop-up notifications and no reading other apps' notifications. External services must be contacted directly through their APIs; backend calls need CORS allowlisting, and API keys must not be shipped in the app.
- Track core integrations must use an app listed by that track. Tracks: Messaging & News (Telegram, Discord, Slack); Crypto & DeFi (Gram Wallet, Polymarket, Hyperliquid, Trust Wallet); Exchanges & Stocks (Binance, OKX, Bybit, Coinbase, Interactive Brokers); AI Assistants & Work (Claude, ChatGPT, OpenRouter, Notion, Google Workspace).
- Financial demonstrations must be testnet, paper-trading or read-only, with no user funds or financial advice.
- Judging weights: usefulness on G2 30%; read/write speed 25%; technical execution 20%; display/voice UX 15%; business potential and safety 10%.
- Event rules permit building on existing open-source libraries/APIs but require the README to say what existed before Nov 23. The local repository history starts Nov 27, so this checkout cannot substantiate pre-Nov 23 project-code history. Do not invent provenance; disclose the repo history and dependencies, and add a truthful build-week contribution note.

## Current end-to-end evidence

**Latest ordinary test run in this workspace:**

| Test | Result |
|---|---:|
| Generic runtime suite | **37 passed, 0 failed** |
| Backend/integration suite | **14 passed, 0 failed, 4 skipped** |
| Beta allowlist and quota-policy unit suite | **3 passed, 0 failed** |
| Workspace TypeScript checks | **Passed** |
| Backend production build | **Passed** |
| Production-mode loopback smoke | **4/4 passed**: liveness 200, database readiness 200, anonymous Manifest status 401, anonymous app list 401 |
| Official simulator build-only check | **Passed**; no rendering or input behavior exercised |

The 4 backend skips are opt-in live AI tests. They were not run in this acceptance pass because each real model call may incur usage cost; do not infer a failure or pass for a new prompt from the skipped tests.

**Previously recorded app-flow evidence** is in `docs/MANIFEST-STATUS.md`, `docs/SIMULATOR-LOCAL-DEMO.md`, and `docs/release-verification.json`: generated schema and official packaging, saved legacy app edits with reload/follow-up/rollback on private test copies, data preservation, and independent source build/pack/browser persistence. These are prior dated results, not simulator or physical-device evidence from the current pass.

**Saved demo application audit:**

| App | Saved now | Export/demo qualification |
|---|---|---|
| Court Ledger | **YES**, version 3; original schema/data hashes recorded before this verification | Offline definition has no external permissions. Suitable for app-level actions/history demo and official packaging; actual G2/simulator rendering remains unverified. |
| ConnectIQ | **YES**, version 2; original schema/data hashes recorded before this verification | Declares `calendar.read` and `calendar.write`. Live per-user Calendar authorization requires separate Google OAuth configuration; never present mock/unconfigured Calendar data as live. Existing standalone export path blocks permission-bearing apps. |
| Inventory Check | **YES**, version 1; added for this request with two fictional sample items | Permission-free offline demo using the generic typed-collection runtime. Its reusable definition lives in `examples/demo-apps/inventory-check/definition.json`; package/source are in ignored generated outputs. This is newly created, not recovered prior user data. |

The before/after verification queried only app names, versions, permissions, and schema/data hashes. Court Ledger and ConnectIQ hashes and versions remained unchanged. Inventory Check was created under the same owner as Court Ledger with two fictional records; no existing app or record was altered.

## Optional package evidence

- **Inventory Check:** official CLI 0.2.0 produced a **149,033-byte** `.ehpk` with SDK 0.0.16 floor 2.2.10. Its source ZIP was independently extracted; `npm install --no-audit --no-fund`, `npm run build`, and `npm run pack` passed. The rebuilt package matched the saved-app export byte-for-byte (SHA-256 `62d55a434348d13566b059cc4dd8b1f797d6adb5c9b4d74ca8a77328571bb6e6`). This is Package Ready only; simulator and Beta Tested remain false.
- **Court Ledger:** official CLI package is **150,357 bytes**, Package Ready true, Beta Tested false, Approved false. This package contains the saved definition but not the user's app records. The independent source installation/repack was not separately rerun for Court Ledger in this pass.
- **ConnectIQ:** no `.ehpk` was created. The standalone exporter blocks declared Calendar permissions because the standalone authorization adapter is not implemented.

## Proposed short description (requires track-fit confirmation)

> Manifest is a phone companion for Even Realities G2 that turns a plain-language work need into a small, glanceable app. A user describes and edits the tool conversationally; Manifest validates a safe structured definition, keeps records separate and portable, and exports source plus an official Even Hub package. The current build demonstrates offline Court Ledger interactions and generic app-generation/export flows. Hardware and official simulator rendering remain unverified in this workspace.

**Suggested track:** AI Assistants & Work, conditional on organizer fit: OpenAI is used by the companion to generate and edit app definitions, but the exported G2 app has no verified direct ChatGPT/Google Workspace service integration. Calendar OAuth is implemented but not configured for real users. Ask the organizers or choose an honestly supported track before submission; do not describe the Calendar adapter as live.

## Unmet criteria / blockers

1. **No public source repository.** Only internal remotes are configured; user must create/choose an account-controlled GitHub/GitLab/Bitbucket destination and push.
2. **No qualifying demo video.** Requires a genuine simulator or G2 run under three minutes. Current environment's three simulator rendering attempts failed with `EGL_BAD_PARAMETER`; physical G2 hardware is not available.
3. **Track-specific service integration is unverified.** The actual on-glasses runtime must demonstrate a useful core interaction with a listed service, or the track/description needs organizer confirmation. Calendar is not configured.
4. **Team registration and DoraHacks submission remain user actions.**
5. **Browser preview is not a public judge environment.** No deployment exists. A public deployment would require separate approval and may incur charges; no publish was performed.

## Exact owner actions

1. Confirm the team's DoraHacks registration and select the final track. For AI Assistants & Work, ensure the demo shows a listed service in the G2 app, not only in Manifest's authoring backend.
2. Create a public source repository, push this checkout including `README.md`, and verify a clean clone can follow its setup instructions. Never include Replit secrets, `.env` values, private records or `generated-artifacts/`.
3. On a machine with a working graphical desktop, run the exact simulator flow in `docs/HACKATHON-DEMO-WORKFLOW.md`. Capture the real 576×288 simulator state and an input-driven change.
4. Record a no-longer-than-3-minute video from the simulator or physical G2, with consent and no private Calendar/user data.
5. Review the description/track disclosure and submit the public repo URL and video on DoraHacks before the listed deadline. Optional `.ehpk` should be from the same validated, demonstrated app.

No paid deployment, App Storage provisioning, Even Hub upload, team registration or hackathon submission has been performed.
