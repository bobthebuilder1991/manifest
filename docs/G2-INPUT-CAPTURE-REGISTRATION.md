# G2 input capture: upstream registration repair

**Newer evidence:** the owner subsequently confirmed `active_event_container
Some(1)` and click injection into ID 1, while an isolated click still failed.
Do not keep attributing that test to missing capture. See
[isolated click transport trace](G2-SINGLE-CLICK-TRACE.md) for the source-only
system-click repair and full diagnostic chain.

## Evidence and limits

The owner reported `inject_input: no active event container` from the official
Windows simulator after the earlier event-decoder fix was deployed. That
message is upstream of JavaScript event decoding: the simulator has no current
input recipient, so it cannot deliver the press to Manifest.

The old code **already included `isEventCapture: 1`**. Actual installed SDK
0.0.16 serialization was inspected; it retains that flag in the startup wire
payload. Adding the same flag again is not an evidence-based diagnosis.

Confirmed application defects/risks:

- Reconnecting/remounting called startup creation again, contrary to the
  official startup-once/subsequent-rebuild lifecycle.
- An outer connection timeout could leave an eventual late native session
  subscribed after its UI had given up.
- One mutable text object served as both input owner and display update target,
  with no independent registration recovery or input-delivery diagnostics.

**Not established:** which exact Windows native operation cleared or failed to
register its capture owner. In particular, a native `textContainerUpgrade`
clearing capture is a hypothesis, not an observed native trace. The replacement
host in our regression tests deliberately injects that fault; it does not claim
to be the official simulator implementation.

The official npm simulator wrapper and distributed binary protocol metadata
were inspected. The wrapper launches a platform-native executable; its Rust
implementation was not available at the checked public repository URL (404).
No claim of a full native source audit is made.

## Implemented repair

Both Studio and future standalone exports use the same lifecycle implementation:

- One full-screen, static, nonempty text container: ID **1**,
  `manifest-input`, `isEventCapture: 1`.
- A separate display text container: ID **2**, `manifest-hud`,
  `isEventCapture: 0`. Display upgrades never target ID 1.
- Exactly one event-capturing container, two unique IDs/names, valid 576x288
  bounds. All z-order fields are omitted consistently; capture is declared
  behind the visible display. Content is bounded to the startup/rebuild limit.
- Subscribe before creating the page. Create once per SDK bridge lifetime;
  reconnects and explicit recovery use full rebuilds with capture flags present.
- Serial native operations; one page owner; stale sessions cannot update newer
  pages. Disconnect unsubscribes without exiting the host or changing records.
- Abort/timeout and definition-change cleanup prevent late session adoption.
- Failed display writes block gesture actions until registration is recovered.
- Dictation page setup shares lifecycle ownership rather than repeatedly
  issuing unrelated startup calls. Audio consent behavior remains unchanged.

The companion shows registration method/result, input/display IDs, last SDK
result, received-input count and allowlisted event metadata. Startup result
**0** means success; **1** invalid, **2** oversize, **3** out of memory.
Rebuild/update results must be boolean `true`. No raw JSON, audio, tokens,
record values, selected text or account IDs enter these diagnostics.

`registered` means the host accepted the request, **not** that native capture
was independently inspected. `receiving` means an input callback arrived. There
is no active-native-container query used here. **Re-register input** explicitly
rebuilds the page without editing or resetting app data.

## Executed verification

On November 28, 2026:

| Check | Actual result |
| --- | --- |
| Shared runtime | 57 passed, including 12 new registration/lifecycle tests |
| SDK/export suite | 3 passed; official SDK model serialization, isolated capture/update IDs, reconnect/rebuild, exported DOM-host execution, records/save/undo/reload |
| API/database suite | 16 passed, 4 opt-in live AI cases skipped |
| Existing audio fixtures | 15 passed |
| Existing browser-local storage | 1 passed |
| Total automated cases above | **92 passed, 0 failed, 4 skipped** |
| Workspace typecheck | Passed |
| API and frontend production builds | Passed; existing nonfatal build warnings |
| Official simulator 0.9.5 on workspace X display/software rendering | **Blocked/failed**, not a native render/input pass |

The real simulator automation service started, but WebView capture returned
HTTP 500 and native logs reported `EGL_BAD_PARAMETER`. Startup console was empty.
Evidence: `generated-artifacts/manifest-simulator/smoke-ov3AUd/result.json`
and sibling `simulator.log`. No framebuffer/input success was manufactured.

Fresh official CLI package from the fictional Survey register fixture:
`generated-artifacts/manifest/b9c3c9d091610f4e71b1e5058937d599/app.ehpk`.
Its sibling source ZIP contains the shared lifecycle. This is not Court Ledger,
not a new whole-platform source archive, and not a hardware-tested package.

No new live model/provider calls, production writes, public publication or
owner-app edits were performed. API tests use isolated test owners. The
existing signed-in browser pass from the previous repair was not rerun and
does not establish native input registration.

## Exact Windows reproduction

This repair is **not automatically published**. The owner must republish before
testing the production URL. Old source downloads and old generated packages do
not acquire the new lifecycle.

1. Close old simulator instances; use one official simulator/webview. In
   PowerShell, confirm the installed version with `evenhub-simulator --version`.
2. After republishing, launch:

   ```powershell
   $env:RUST_LOG="debug"
   evenhub-simulator https://peaceful-dental-cylinders.replit.app --automation-port 9898 --no-glow
   ```

3. Sign in with the existing allowlisted account **inside that simulator's
   webview**. Open Court Ledger in Studio (a test copy is preferable). A normal
   external browser's preview does not register this simulator's capture.
4. Click **Connect Even G2** in that webview. Inspect **Input capture** below
   the preview. Expect `startup result 0`, input #1 flag 1, display #2;
   `registered`/0 events is expected until the first press. Any rejection is
   actionable evidence; do not interpret a stale HUD frame as connection.
5. Focus a counter plus control, then press the simulator's **Click**. Expect
   `receiving`, an increasing received-event count, and a changed counter/HUD.
6. If the native log still reports no active event container, press
   **Re-register input**. Expect `rebuild result true`; try Click again.
   This rebuild does not reset scores or collections.
7. Navigate screens, start/pause a timer and click again during display updates.
   Capture remains ID 1; update result must be `true` and updates target ID 2.
8. Disconnect/reconnect without reloading the host. Expect `rebuild`, not a
   second startup call; verify another Click and saved-state reload.
9. Re-export a test app after publishing the repaired server. Extract its
   `source.zip`, run `npm install`, `npm run build`, `npm run pack`, then
   `node serve.mjs` and open the printed address in a fresh simulator. It uses
   local app records, not a copy of private Manifest records. Repeat inputs.

If steps 5/6 still fail, retain only the diagnostic status (phase, method,
result, IDs and event count), simulator version and command names/results.
Native debug logs can contain displayed private text: redact them before
sharing. This result would require Windows host-level investigation; do not
claim that parser fixtures prove that host bug fixed.

For the repository's reproducible permission-free local harness:

```sh
pnpm --filter @workspace/api-server run test:simulator
# Or a manually inspectable demo server:
pnpm --filter @workspace/api-server run test:simulator --demo
```

The harness now copies all current shared lifecycle/HUD dependencies. A ping or
build-only pass remains insufficient; require a real lit framebuffer and
changed rendered state after input.

## Official references consulted

- https://hub.evenrealities.com/docs/build/display
- https://hub.evenrealities.com/docs/build/page-lifecycle
- https://hub.evenrealities.com/docs/test/simulator
- https://github.com/even-realities/everything-evenhub/blob/main/plugins/everything-evenhub/skills/simulator-automation/SKILL.md
- Installed official SDK 0.0.16 declarations, serializer and runtime methods
- Installed official simulator 0.9.5 launcher and distributed native binary
