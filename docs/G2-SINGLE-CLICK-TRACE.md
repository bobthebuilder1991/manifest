# Isolated G2 click: transport trace and evidence

**Follow-up:** the owner has now confirmed the main interactions in Windows.
See [rapid input and timer QA](G2-RAPID-INPUT-AND-TIMERS.md) for the subsequent
exit/save race repair, timer controls and newer test results.

## What changed in the diagnosis

The owner's newer Windows logs show two containers, input ID 1 capturing,
`active_event_container Some(1)`, and click injection into ID 1. Those logs
supersede “no active container” as the explanation for that particular test.
A later double-click/shutdown must not be treated as an explanation for a
separately retested single click.

The installed official versions are SDK **0.0.16**, simulator **0.9.5**, and
pack CLI **0.2.0**. The Windows machine's current simulator version still needs
to be captured with `evenhub-simulator --version`.

## Confirmed application bug, with a native-verification boundary

The decoder accepted explicit `sysEvent.eventType: 0`, but categorically
rejected `sysEvent` when its event type was absent. Source-only system touch
notifications therefore never reached selected-action resolution.

This is a reproducible application bug, not proof that we have observed the
owner's exact current incoming Windows payload. An independently published
simulator/device investigation reports single-click notifications shaped as
`sysEvent: { eventSource: 1 }`, with swipe types delivered on text events.
That report corroborates the case; it is not our physical-device evidence.

SDK 0.0.16 **preserves an explicit numeric zero** in the inspected paths.
Do not claim that this SDK always strips zero. An omitted/null protobuf enum
stays absent after parsing, which is a different case.

The generic repair accepts a default/omitted/null click enum on system events
only when the normalized source is official glasses-right **1**, ring **2**,
or glasses-left **3**, and no IMU data is present. Empty system events,
dummy/unknown sources, explicit unknown enum values, lifecycle, IMU and long
press notifications do not become clicks.

## Official transport inspected and executed

The full native Rust simulator source was not found among the public official
repositories. However, the installed official native executable contains its
readable JavaScript bootstrap. The test extracts that exact source, rather than
hand-writing a similar transport.

The real bootstrap:

1. Receives a native `TextEvent` / `SysEvent` / other supported tagged event.
2. Converts it to `[eventType, data]`.
3. Calls `window._listenEvenAppMessage` with method `evenHubEvent`.
4. The actual installed SDK parses that notification and dispatches its browser
   `CustomEvent`.
5. The actual SDK `onEvenHubEvent` subscription calls Studio's adapter.
6. The controller resolves the focused action, executes it, receives records
   and requests the next native HUD update.

The transport source executed in the test has SHA256:

```text
dd13fb80e157aedefc175b2e0eec9a4cc07ebb167be8e4d5d559b890c4ff67d7
```

This test uses the actual simulator JavaScript and actual SDK/event bus in a VM.
It supplies tagged input at the native-channel boundary and a controlled native
method receiver. **It does not execute Rust input injection, LVGL, WebView
graphics or physical G2/R1.** That limitation is explicit in the test output.

## Safe diagnostic panel

Studio and newly exported standalone apps include **Safe input trace**.
It is a bounded, memory-only trace; it is not sent to a server or model.

Expected stages for one successful Studio click:

```text
subscription.check     SDK attached, raw hook current, bridge instance matches
transport.received     raw type/shape, channel, eventType/source/container metadata
sdk.received           normalized SDK shape and enum metadata
input.normalized       gesture=click, screenId, selected targetId
dispatch.started       action=increment, blockId, beforeValue
persistence.request    mode=server
persistence.response   result=saved, returned definition version
dispatch.complete      beforeValue=N, afterValue=N+step
hud.request            display containerID=2
hud.result             result=true
```

Ordering may include intervening HUD “Saving…” updates. `saved` on a server
response means the API promise resolved, not an independent database read-back.
Reload is the user-facing read-back check. Standalone storage traces distinguish
browser-local save from native storage synchronization; neither means cloud
persistence.

The panel includes **Clear trace** and **Check listener**. The latter reports
whether the subscription remains attached, the transport observation hook is
still current, and the SDK instance still matches the window bridge. It does
not replace or dispatch extra input events.

Only allowlisted metadata, stable definition/action IDs and numeric state are
retained. Missing/null/zero enums remain distinguishable. No full raw payloads,
tokens, cookies, audio, form text, record contents, user/account IDs or raw error
messages are copied. Numeric app values can still be private: review before
sharing. Errors report sanitized categories and HTTP status when available.

## Actual final verification — November 28, 2026

| Suite | Final result |
| --- | --- |
| Shared runtime, including trace/privacy and source-only system-click cases | 61 passed |
| SDK/export, including exact simulator transport replay through real SDK | 4 passed |
| Authenticated API/database integration, source-only click and ownership denial | 16 passed, 4 live-model cases skipped |
| Existing audio fixtures | 15 passed |
| Browser-local storage | 1 passed |
| **Total automated cases** | **97 passed, 0 failed, 4 skipped** |
| Workspace typecheck | Passed |
| Backend and frontend production builds | Passed; existing nonfatal warnings |

The transport replay verifies a generic Survey register counter change,
selected decrement, ring source, independent double-click exit handling,
serialized saved records, actual outgoing HUD update and subscription cleanup.
The separate authenticated action-route test verifies HTTP 200, actual
database reload, and cross-user 404 with a disposable legacy app, not the
owner's Court Ledger.

A fresh official package and matching source were produced by the export test:

```text
generated-artifacts/manifest/f1000c4e47e4ee59f8851bc080eaba74/app.ehpk
generated-artifacts/manifest/f1000c4e47e4ee59f8851bc080eaba74/source.zip
```

The exported runtime executes source-only clicks, timers, form Save, Undo,
navigation, reconnects and persisted reload in the DOM host test. The fixture
is explicitly fictional and not a copy of private user records.

The last genuine native automation attempt in this workspace is retained at
`generated-artifacts/manifest-simulator/smoke-ov3AUd/result.json`: it could start
the automation service but could not create a WebView snapshot, with
`EGL_BAD_PARAMETER`. It is a **failed/blocked native attempt from the preceding
repair**, not a new native pass. No identical graphics retry or signed-in
browser test was run for this change. Current Windows and physical input
remain unverified until owner evidence arrives.

## Exact Windows capture instructions

This change is not automatically published. Republish first, then:

1. Close old simulator instances. In PowerShell:
   ```powershell
   evenhub-simulator --version
   $env:RUST_LOG="debug"
   evenhub-simulator https://peaceful-dental-cylinders.replit.app --automation-port 9898 --no-glow
   ```
2. Sign in inside the simulator webview, open Court Ledger (preferably a test
   copy), and click **Connect Even G2**. Do not connect from an unrelated browser.
3. Focus **Home Score +** using the simulator controls. Note its score, then
   open **Safe input trace** below the companion HUD.
4. Click **Clear trace**, then **Check listener**. Do not clear the app's data.
5. Press the simulator's **Click exactly once**, then wait about three seconds.
   Do not double-click, press Exit or click the companion score button.
6. Click inside the trace text area, press **Ctrl+A**, then **Ctrl+C**. Save
   that text before refreshing. Report simulator version and current capture
   registration result alongside it.
7. Only after retaining the trace, refresh and verify the saved score. Reconnect
   for another native test; use a new trace per isolated input.

If the Safe input trace panel is absent, the simulator is still using an older
build/page. Restart it after republishing.

How to locate a remaining failure:

- No `transport.received` and no `sdk.received`: transport/subscription boundary;
  inspect `subscription.check` and native logs.
- `transport.received` without `sdk.received`: SDK notification routing/event bus.
- `sdk.received` followed by `input.ignored`: inspect exact enum/source metadata.
- Normalized click but `dispatch.skipped`: busy or read-only selection.
- `dispatch.error` / rejected persistence: inspect sanitized status plus the
  companion error. No spending limits are automatically changed.
- Successful persistence but unchanged `afterValue`: action/state/cache resolution.
- Changed state but failed/missing `hud.result`: display update path.

Do not share an unfiltered `/api/console` dump: the SDK and simulator themselves
may log full displayed text even though Manifest's safe trace does not.

## References

- https://hub.evenrealities.com/docs/build/device-apis
- Installed SDK 0.0.16 declarations, serializers, host message handler and listener
- Installed simulator 0.9.5 platform executable: embedded event channel bootstrap
- https://github.com/even-realities/everything-evenhub
- Independent corroboration, not our hardware test:
  https://y16ra.dev/blog/2026/even-hub-g2-my-first-app
