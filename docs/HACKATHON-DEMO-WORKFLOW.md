# Manifest — frozen submission demo

Use the already working published ConnectIQ and Court Ledger flow. Do not alter
the saved app definitions, recreate records, rotate credentials or replace the
published build just to record the demo. This document does not authorize a new
Google Calendar write. No event was created during this verification.

## Evidence boundary

The founder reports that ConnectIQ companion voice → real Google Calendar
confirmation/write → native Windows simulator HUD works. Court Ledger scoring,
timer start/pause/resume/reset, undo, history and restart persistence were also
user-confirmed. The agent has not reproduced that native run. The newer
split-screen agenda, optional Hub, physical microphone, locked phone and G2/R1
remain separate unverified items.

## Set up the existing account

1. Open the published site at
   `https://peaceful-dental-cylinders.replit.app` and sign into your own account.
2. Open Settings and verify your personal Google Calendar shows **Connected**.
   If disconnected, choose Connect, authenticate on Google's separate consent
   page, grant the requested Calendar access, and return to Manifest. Do not show
   OAuth codes, account addresses or credentials in the recording.
3. Open the existing ConnectIQ. Its Calendar tab needs your explicit
   `calendar.read` grant for reads; `calendar.write` is separate and only needed
   for an intentionally approved write. Do not recreate/edit the saved app.
4. On Android Chrome, select the available **Browser microphone**, accept
   recording/transcription consent, start/stop deliberately, and review the
   transcript. The ordinary browser is not a G2 microphone.
5. For the native HUD, use the same official Windows simulator session and
   connection procedure that already worked. Open the published Studio page in
   its WebView, sign in, and select **Connect Even G2**.

## Exact Windows launch commands

From Windows PowerShell, if the official simulator is not already installed:

```powershell
npm install -g @evenrealities/evenhub-simulator@0.9.5
evenhub-simulator --version
$env:RUST_LOG = "debug"
evenhub-simulator "https://peaceful-dental-cylinders.replit.app/dashboard" --automation-port 9898
```

Sign in **inside that simulator WebView** and open the existing app. A signed-in
Chrome tab does not prove the simulator WebView has the same session. If this
does not reproduce the previously working host, return to that known-good
session rather than experimenting during recording.

The automation endpoint being alive is not a native rendering pass:

```powershell
Invoke-RestMethod http://127.0.0.1:9898/api/ping
Invoke-RestMethod http://127.0.0.1:9898/api/console
Invoke-WebRequest http://127.0.0.1:9898/api/screenshot/glasses -OutFile glasses-before.png
# Read-only within an agenda; never inject clicks blindly into an app.
Invoke-RestMethod http://127.0.0.1:9898/api/input -Method Post -ContentType "application/json" -Body '{"action":"down"}'
Invoke-WebRequest http://127.0.0.1:9898/api/screenshot/glasses -OutFile glasses-after.png
```

Inspect logs locally before sharing: console traces may contain your event
titles/transcripts. Do not publish raw logs with personal data. Keep screenshot
RGBA channels intact; a 200 response or ping alone is not a display pass.

## Safe Calendar rehearsal: no new event

1. Use a public-safe existing event or hide sensitive titles.
2. Say/type **“Show me my upcoming meetings today.”**
3. Review command → Confirm and run. Verify results against your Calendar.
4. Choose **Show Calendar result on glasses** explicitly. No automatic disclosure
   is assumed.
5. If the new agenda is actually deployed: Up/Down selects events; Click opens
   complete paginated details; Click returns; select Close to return to the
   app's unchanged focus. Load more requests the next real provider page.
6. If you still see the older overlay, do not claim the split-screen agenda is
   live. Use the already verified display in the video.
7. To demonstrate write safety without writing: request a scheduling command,
   show the exact title/date/timezone/start/end/calendar review, then **Cancel**.
   An approved creation must be separately intentional; do not repeat a write
   after an uncertain result without checking Google first.

## Court Ledger rehearsal

Use the same known-good simulator session. Show an existing score/clock/history
without overwriting records. If changing a score for the video, use a disposable
copy or the demo state you deliberately intend to change, then show one action
and Undo. Do not rapid-click during the recorded fallback; distinct rapid input
and host-classified double-click are not equivalent. Preserve the official
double-click/exit confirmation.

## 1–3 minute real-day video

- **0:00–0:15:** “Before my next meeting, I need the right information without
  looking down.” Name Manifest and the AI Assistants & Work track.
- **0:15–0:40:** Show account Connected and app grants without exposing identity.
- **0:40–1:20:** Read authorized real Calendar data by companion voice, then show
  it on the actual official simulator; visibly interact with the HUD.
- **1:20–1:45:** Show exact write review and cancellation, or existing footage of
  an intentionally confirmed real write. State which input was the companion mic.
- **1:45–2:15:** Show Court Ledger or a brief validated app-generation/editing
  example; do not substitute a browser mock for simulator footage.
- **2:15–2:45:** Explain: “Manifest turns informal requests into persistent,
  editable apps, not just answers.” Show repository/setup link and limitations.

The organizer requires a video **up to three minutes**, not a physical G2 test.
One minute is a useful minimum target, not an official lower bound. No fake HUD
overlay, fabricated Calendar data, hardware claim or native-mic claim.

## Optional republish — only after preserving recorded fallback

No republish is needed to submit footage of the existing verified demo.
If you deliberately want the newer agenda:

1. Save the working demo footage and source download first.
2. In Replit Publishing, select **Republish** for the current frontend and API
   together, review any database-change prompt, and stop if it proposes an
   unexpected/destructive change. No schema changes are part of this freeze.
3. Wait for a successful release; close/reopen the simulator WebView to remove
   the old bundle. Reconnect Calendar only if the actual connection is absent.
4. Run the read-only agenda rehearsal above. Verify details/paging/Close, privacy
   expiry and official Menu/exit, with no mutation of the underlying app.
5. A republish does not create the missing native Manifest Hub package/pairing.

## Source-only local checks

From a clean clone with Node 24/pnpm 10 and your own local configuration:

```sh
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm --filter @workspace/manifest-runtime test
pnpm --filter @workspace/api-server test
pnpm --filter @workspace/api-server test:hud
pnpm --filter @workspace/api-server test:hub
pnpm --filter @workspace/api-server test:audio
node artifacts/api-server/calendar-command-ui-test.mjs
node artifacts/api-server/semantic-hud-ui-test.mjs
PORT=5000 BASE_PATH=/ pnpm run build
pnpm --filter @workspace/api-server test:simulator:build
```

See SOURCE-SETUP.md for same-origin routing and a disposable database. Do not use
production credentials or enable paid/live-provider flags to run fixture tests.
