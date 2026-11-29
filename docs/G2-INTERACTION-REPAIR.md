# Generic G2 gesture repair

**Superseded native-input status:** the owner subsequently reported
`inject_input: no active event container` on Windows. The parser repair below
does not prove native registration. See [input capture registration](G2-INPUT-CAPTURE-REGISTRATION.md)
for the newer lifecycle repair, 92 passing automated cases, blocked native
attempt, honest root-cause limits and Windows reproduction steps.

## Root cause and evidence

The old Studio and standalone handlers subscribed to the SDK but read only
`event.textEvent ?? event.listEvent`; system input was discarded. The official
installed SDK 0.0.16 exposes `sysEvent`, including click 0 and input source.
The regression tests reproduce the failure condition using the actual official
SDK parser with system/text/list host envelopes.

This explains why a host can render and deliver scroll navigation but its
system-channel clicks do nothing. The exact Windows payload has not been
captured here. The owner reports native Windows HUD rendering and navigation;
neither a successful post-fix Windows input test nor physical G2 testing is
claimed.

## Implementation

- Both Studio and exported apps use the same controller for focus, actions,
  navigation, countdown rendering, transient field drafts and Undo.
- The shared decoder handles SDK-normalized text/list/system envelopes,
  preserves click zero, and ignores lifecycle/audio/IMU/unsupported events.
- A selected counter exposes + and -; timer exposes Start/Pause; checklists
  toggle and navigation controls open their destination. Supported collection
  page controls and app-wide Undo can also be focused.
- Save is a real glasses action only after fields are entered on the companion.
  Without a prepared valid numeric draft it displays a companion-input message,
  not an invented record. A successful save consumes its draft.
- Calculations, aggregates and text are read-only. Keyboard input, record edits,
  delete/reset confirmation and arbitrary search/filter entry stay on companion.
  There is no automatic score-to-snapshot mapping unless the app declares it.
- Account-backed dispatch now awaits the authenticated server result before
  updating controller records. In-flight duplicate clicks cannot dispatch a
  second mutation. Failures remain visible and recoverable.
- Ordinary record responses no longer disconnect the SDK session just because
  the spec object has a different JavaScript identity. Real definition changes
  still require reconnection.
- Native text upgrades are serialized to prevent stale renders overwriting
  newer state. Standalone refresh prefers existing local data over a stale
  native storage copy; failed native backup is labeled as browser-only storage.

## Reproduce locally

```sh
pnpm --filter @workspace/manifest-runtime test
pnpm --filter @workspace/api-server run test:hud
pnpm --filter @workspace/api-server test
```

The HUD integration runner uses the actual Studio SDK adapter with a fixture
host, the official SDK's payload parser, a freshly generated standalone source
tree and a DOM fixture host executing the actual bundled app. It produces a
real official-CLI `.ehpk`. This is automated fixture execution, NOT simulator
framebuffer or physical-device validation. API persistence uses an isolated
disposable app; existing saved definitions and records are never edited.

## Owner verification after deployment

No automatic publish or GitHub push was performed. After reviewing/publishing
the update, refresh the simulator's Manifest page and reconnect Even G2 in
Studio. Confirm the > line names the intended action, press Click once, and
verify companion/HUD both update. Check clock Start/Pause, swipe focus/navigation,
Undo, and prepared form Save. Refresh to verify persistence.

Existing downloaded `.ehpk` files are unchanged: export a NEW package to include
the repaired runtime. Test that package/source independently with the official
Windows simulator. A passing browser/fixture run does not establish native
Windows input routing, physical G2/R1 behavior, lifecycle or beta approval.

## Actual verification results — 2026-11-28

- Shared runtime: **45 passed** (including eight new HUD regression tests).
- SDK/standalone HUD runner: **3 passed**. Includes official SDK envelope
  parsing, actual Studio SDK adapter execution with a fixture host, serialized
  display upgrades, and actual exported-app execution in a DOM fixture host.
- API/database suite: **16 passed, 4 live-model tests skipped**. The new test
  sends system-click-generated actions through the authenticated action route,
  reloads persisted records and verifies cross-user denial.
- Browser-local storage: **1 passed**; existing audio fixtures: **15 passed**.
- Total automated test cases above: **80 passed, 0 failed, 4 skipped**.
- Workspace typecheck and full production build: **passed**.
- Production-mode loopback HTTP smoke: **4/4 passed**, including anonymous 401s.
- One actual signed-in Studio browser journey with a newly created test user
  and disposable app: **passed** for counter save/HUD update, timer start and
  pause, form draft indication, record save, Undo and persistence after reload.
  No native gestures were claimed in that browser check. The fixture row was
  deleted; no owner app was edited. Its initial invalid screen/block identifier
  collision was corrected in the fixture only before running the journey.
- A fresh official package was generated at
  `generated-artifacts/manifest/99cbb16c6c1bd7ab81206f5c021dbf1a/app.ehpk`.
  This is a fictional Survey register fixture, NOT the owner's Court Ledger.
  Matching independent source is the sibling `source.zip`.

Minor browser observations: companion DOM button focus moves to the page body
after a pending counter save; HUD action focus remained usable. Directly
inserting an invalid definition into the database still produces a generic
error boundary; ordinary creation validates definitions before saving.

No real AI generation, production write, automatic deployment, public GitHub
push, physical-device test or successful native simulator input test was
performed for this repair.
