# Judge Demo Workflow

This is a reproducible **local** workflow, not a public judge URL. The current Replit workspace's official simulator rendering is blocked; run the simulator section on a graphical desktop with the official Even Hub simulator installed.

## Before recording

- Use a public-safe test dataset only. Do not show private records, credentials, Calendar contents or AI prompts containing personal data.
- Pick one supported track and prove its core service interaction inside the G2 app. Today that is still a submission blocker: the current stored examples do not have a verified live track-service interaction on G2.
- Keep a second, short app-generation/editing segment to show Manifest's differentiator. Do not present this as a substitute for the G2 app demo.
- Keep all interactions in foreground. G2 cannot show background notifications and cannot display camera/speaker output.
- Have `Court Ledger` available for generic score/history demonstration. Do not imply a verified hardware run.
- `ConnectIQ` has Calendar permissions; demonstrate only its non-live UI unless the owner's per-user OAuth is configured and the displayed source is actually authorized.
- `Inventory Check` is now saved as a permission-free demo with two fictional items. It was newly created for this request; it does not restore prior deleted test records.

## Companion acceptance rehearsal

In the signed-in Manifest preview:

1. Open the existing Court Ledger record and confirm the current saved app/version and scores without editing the original during rehearsal.
2. Use a private test copy to run an ordinary conversational edit, reload, submit a follow-up edit, inspect version history, and rollback. Confirm runtime records remain.
3. Add/change a test record and reload. Confirm the test copy's collection data persists.
4. Export that same private test copy through Publish. Verify `Package Ready`, `.ehpk` link and source archive; do not claim Beta Tested or Approved.
5. Run the standalone source with `npm install`, `npm run build`, `npm run pack`, then start `PORT=5173 node serve.mjs` in another terminal. Use a clean browser profile and confirm records remain after reload. This validates standalone browser execution, not G2 rendering.
6. Delete only the private test copy after recording its result. Leave Court Ledger, ConnectIQ, Inventory Check, and all unrelated records untouched.

## Official simulator rehearsal on a graphical desktop

From the public source clone, install dependencies and run:

```sh
pnpm install
pnpm --filter @workspace/api-server run test:simulator
```

The automated harness must capture:

- a real WebView screenshot,
- a lit 576 × 288 RGBA glasses framebuffer,
- a press/tap event, and
- a changed decoded-frame hash after input.

All four are required for a simulator pass. A successful server ping, accepted input request, browser HUD screenshot or `test:simulator:build` is not a pass.

If the automated runner is incompatible with the host but the supported official simulator GUI works:

1. Start the deterministic demo server with `pnpm --filter @workspace/api-server run test:simulator --demo`.
2. Use the printed local URL and exact official simulator command from a second terminal.
3. Wait for the app to load; capture WebView and glasses frames.
4. Press once and confirm the displayed counter changes, then retain both frames and console output.
5. Use only the captured simulator footage for the hackathon video. If no real framebuffer appears, stop and mark simulator verification blocked.

Detailed troubleshooting and the previous three EGL failures are documented in `docs/SIMULATOR-LOCAL-DEMO.md`.

## Suggested three-minute video outline

Do not record until the simulator or device path has passed:

- **0:00–0:20** — Name the everyday problem and target user.
- **0:20–0:45** — Show the actual track-service data on the G2 simulator/device.
- **0:45–1:35** — Demonstrate one glanceable result and a fast voice/tap/R1 action, then show the resulting write/confirmation.
- **1:35–2:15** — Briefly show Manifest creating or editing the app and preserving app records in Studio.
- **2:15–2:45** — Show the same validated app packaged and a realistic offline/recovery path.
- **2:45–3:00** — State the privacy/safety boundary and unverified limitations accurately.

Keep footage legible, under three minutes, free of notifications/private data, and visibly from the official simulator or G2. Do not add fake overlays or describe browser previews as simulator captures.
