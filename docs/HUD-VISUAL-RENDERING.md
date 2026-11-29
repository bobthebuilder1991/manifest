# Universal generated-app HUD

## What changed

All generated apps use one semantic layout renderer. It reads the existing
definition and current records; it does not edit definitions, migrate data, or
special-case app names. Existing apps need no conversational rewrite.

- Prominent scalar metrics and timers; aligned supplementary label/value rows.
- Real timer/checklist progress, selected-item visibility, warning strips.
- Real grouped aggregate bars sharing one field/measure and a zero baseline.
  Negative values become rows; absent data is an empty state, not a fake chart.
- Collection rows with aligned values and actual match/page metadata.
- Explicit overflow, readable selected-action rail and full accessible descriptions.
- XML escaping, bounded text and no external assets or chart data.

Calendar details stay opt-in. The Calendar flow still uses its existing private
overlay and one-use external-write confirmation; this renderer grants no access.

## Real SDK constraints and implementation

Checked against official display documentation and installed SDK 0.0.16:
https://hub.evenrealities.com/docs/build/display

G2 is 576×288 with 16 monochrome green levels. Firmware text containers do not
offer custom font sizes/weights/alignment. Image containers are at most 288×144,
with at most four per page. One unchanged text/list container captures input.

The shared scene is an SVG rasterized **in the browser/WebView** into four
288×144 PNG tiles. Pixels are quantized to 16 grayscale levels. The official SDK
`updateImageRawData` transports the images for host conversion/display.
No invented native drawing/font API is used. The browser preview draws the same
scene; screenshots use initialized defaults, never private hosted records.

Graphics pages have six containers: capture #1, blank native text #2, image
tiles #3–6. All have unique z-orders. The input owner is never upgraded.
Screen menus and mandatory system exit remain. Graphic registration or image
rejection rebuilds a two-container native-text page with the same input/menu.
Native text fallback cannot reproduce large/custom typography.

Image, text, page, standalone storage and microphone-control bridge calls are
serialized. Unchanged tiles are skipped; superseded queued scenes coalesce.
In-flight tiles cannot be recalled; image transfer is slower than text and is
not a promise of animation or precise per-second hardware refresh.
Disconnect/shutdown invalidates further sends. Rendering does not execute app
actions or change accepted-write ordering.

Companion diagnostics identify graphics/text mode, fallback and SDK image result.
SDK acceptance is not evidence that native pixels appeared or input was delivered.
The trace does not include scene text, records, images, audio or credentials.

## Reproduce local checks

```sh
pnpm --filter @workspace/manifest-runtime test
pnpm --filter @workspace/api-server test:hud
pnpm --filter @workspace/api-server test
node artifacts/api-server/calendar-command-ui-test.mjs
node --experimental-strip-types artifacts/api-server/hud-visual-review.mjs
```

The last command writes synthetic visual fixtures and a browser Canvas check to
`generated-artifacts/hud-review/index.html`. The fixtures are not your apps or
evidence of a native simulator/hardware pass. Outputs are excluded from Git and
deployment. The page verifies PNG signatures, four tile dimensions and actual
grayscale pixel readback using the browser's Canvas implementation.

## Owner's next native test

1. Review the updated development Studio preview. Republish manually when ready;
   this change does not publish itself.
2. Open the published app in the official Windows simulator, sign in and open
   an existing saved app. Disconnect/reconnect to create the new image containers.
3. Check companion diagnostics: `Designed image tiles`, SDK image result, input
   capture registered, and received event count. Text fallback is explicitly shown.
4. Check metric readability, selected action, click increment, swipe focus, Menu
   navigation, timer Start/Pause/Resume/Reset, Undo and saved history.
5. Check timer image latency and rapid inputs separately. A host-classified
   double-click is still a system action, not two mutations.
6. Export **a fresh** source/package; older downloads do not acquire this renderer.
   Run its documented independent build and official simulator workflow.
7. Test G2/R1 physically when available. No physical display, R1 input, native
   bitmap rendering, BLE latency or new Calendar overlay rendering is claimed
   verified by browser/SDK-fixture tests.

No user record edits, Calendar writes, public publication or paid services are
part of this design verification.

## Verified locally on 2026-11-29

- Shared runtime: **116 passed, 0 failed**.
- Backend integration: **26 passed, 0 failed, 5 opt-in live tests skipped**.
- Official SDK transport/export: **9 passed, 0 failed**. Includes installed SDK
  validation of the six-container image page, unchanged input/menu behavior,
  fallback, storage serialization, fresh independent runtime execution,
  save/Undo/navigation/persistence/reload and an actual official `.ehpk`.
- Calendar review UI: **4 passed, 0 failed**, including its parent scenario.
  Uses a controlled fixture, not a real Google write.
- Runtime/backend/frontend typechecks and frontend/backend builds passed.
  Frontend retains nonfatal bundle-size and dependency-annotation warnings.
- Six synthetic layouts rendered to PNG. Desktop and 402px mobile screenshots
  inspected. The browser Canvas check produced four correctly sized PNG tiles
  and pixel-readback confirmed all 16 grayscale levels.
- No new live LLM call, real Google write, native graphical simulator pass or
  physical G2/R1 test was performed. Native image throughput and final
  on-device visual quality require the owner's simulator/hardware retest.

Visual check artifacts: `generated-artifacts/hud-review/`.
These local results do not establish production deployment freshness.

## Bounded cosmetic polish and native baseline

The owner subsequently confirmed the image-based scoreboard and clock render in
the official Windows simulator and live timer graphics update. This is
user-observed native evidence for the preceding image renderer, not physical
G2/R1 evidence.

The approved follow-up changes only the shared scene presentation:
system sans-serif typography with tabular digits, conservative proportional
label fitting, quieter 1px dividers, consistent drawn play/pause/reset icons,
subtle focus indicators and safer footer spacing. Single-timer action labels
become Start clock / Pause / Resume / Reset. Multiple timers retain their names;
legacy verb-prefixed timer labels are handled without editing definitions.
The full original selected action remains in the accessible description.
The selected completed checklist row stays bright, rather than dim-on-highlight.

No SDK capture/lifecycle/transport, Calendar, dispatch, timer, schema, data or
native-text fallback behavior changed. The builder is copied into fresh exports,
so this polish applies without modifying saved apps.

Focused verification for this polish: **119 runtime tests, 9 SDK/export tests
and 4 Calendar UI tests passed; 0 failed**. Shared/frontend typechecks and
frontend build passed. The export test produced a fresh official `.ehpk`.
Synthetic desktop visuals and browser PNG/grayscale conversion were checked.
The existing nonfatal frontend bundle-size warning remains.

The polished revision itself still requires the owner's Windows visual retest.
System font selection can vary by host. No new native or physical run, real
Calendar write, live provider call or automatic publication was performed.
