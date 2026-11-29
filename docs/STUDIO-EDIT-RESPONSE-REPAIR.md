# Saved-edit response corruption and safe recovery

## Confirmed failure

A read-only production inspection found the reported StockCheck edit already
saved as definition version 2, schema version 2. Its canonical definition uses
strict `lt` field-to-field comparisons in the count, list and warning rules.
The product values specified by the user remained unchanged. No production app,
record, permission, configuration or deployment was modified by this repair.

The previously published generated API validators omitted `valueField` from
collection conditions. Both the compose response and subsequent GET response
silently stripped that operand:

```json
{"field":"amount","operator":"lt","valueField":"minimum"}
```

became:

```json
{"field":"amount","operator":"lt"}
```

The canonical database definition was valid, but the wire definition was not.
`RuntimePlayer` parsed the incomplete definition through `rs()`, causing a
`ZodError` and the surrounding page-wide error boundary. This was reproduced in
a signed-in browser using the actual production-shaped definition and the
previously published response serializers—not merely inferred from HTTP logs.

Production logs contained successful transcription and compose responses near
the incident, but no owner-correlated frontend crash report. No verbatim native
Android stack was available. Server success alone did not establish rendering
success; the read-only saved-version check and reproducible serialization loss
provided the decisive evidence.

## Repairs

- OpenAPI and regenerated validators retain comparison operands. Existing local
  predicate/binding/query schema additions are also covered by round-trip tests.
- A generic transport invariant runs **before** creating or versioning a
  definition. A rejecting or lossy response schema fails closed before a write.
- Runtime rendering is isolated from Studio's editor and version history.
  Invalid definitions show a local recovery panel instead of taking down Studio.
- Recovery reads the latest saved version; it never replays compose.
- An uncertain edit response disables further submission until a saved-version
  check. An in-flight guard rejects duplicate submit events.
- The previous request is held separately after reconciliation, not left queued
  in the input. Restoring text is an explicit action and does not submit it.
- Production diagnostics show an error category and public bundle reference,
  not raw API responses, prompts, records or stack traces.
- Mobile fixes constrain grid children, conversation text, source selection and
  Studio tabs; mobile navigation wraps at narrow widths.

### Android “Try again” follow-up

The old button only cleared React's caught-error flag. It retained the same query
cache and component props, so a persistent rendering error immediately threw
again. That produces the appearance of an unresponsive button; it was not a
request to reload authoritative app state.

Both the full boundary and local preview recovery now share recovery controls:

- **Try again** requests a full document reload, not a compose/action retry.
- **Back to Library** is a fixed same-origin native link. It does not depend on
  the failing router subtree or reuse browser history containing a mutation.
- A recent-reload notice explains when the same error persists. Only a temporary
  timestamp is stored in session storage, scoped to the current path.
- Blocked storage cannot block reload. If navigation throws or does not leave
  the page, the controls show guidance and remain recoverable.
- Reload rebuilds the in-memory query cache. It does not delete cookies, stored
  offline copies or account records. The page warns that unsent text may be lost
  when reloading or navigating away.

Follow-up verification:

- Four recovery/diagnostic unit tests passed.
- Four React DOM interaction scenarios passed (the runner reports five tests
  including their parent): reproduction of the old immediate rethrow, one reload
  despite repeated clicks, persistent-error notice/native Library link and
  route-key reset, and recoverable blocked navigation. Navigation is stubbed in
  these DOM tests; this is not real browser navigation or Android evidence.
- A signed-in 412×915 touch context loaded the deliberately failing Studio
  component and displayed the real full-page boundary with both controls.
- The browser tool then rejected interaction commands at argument validation,
  including a corrected trivial read-only probe. No Try-again tap, actual
  reload/Library navigation, or 320-pixel recovery sequence completed in this
  follow-up. Those checks are **unverified**, not passed.
- The additional disposable fixture was removed through the owner-checked
  development helper; app and version row counts were both zero. No production
  records or apps were changed. No model or transcription calls were made for
  this follow-up.

### Persistent-open escalation: production recheck

A later read-only check found the original StockCheck still saved at definition
v2 / schema v2. Its definition was deeply equal to the exact saved-definition
fixture used for the serializer repair. The owner's requested product spot-check
still matched quantity **15**, reorder point **5**. No original app, record or
version was written, recreated, deleted or rolled back. No data migration is
needed for this valid definition.

The deployment investigation found the latest successful live build was created
at **2026-11-29 01:55:59 UTC**, completed by **01:58:28 UTC**, and still served
`index-B5xF3kYS.js`. It lacked the new preview-recovery text and native Library
escape. Server telemetry did not capture a new frontend exception or identify
this app's authenticated GET response, so the exact current production crash is
not independently confirmed. A successful deployment or absence of server 5xx
does not establish that a client app renders.

Fresh verification on a disposable development copy:

- Both saved-app GET and edit-response serializer checks passed: the earlier
  serializer removes required field operands; the repaired serializer preserves
  them and the runtime accepts the definition.
- Replaying the old response through the actual `RuntimePlayer` in a browser
  reproduced the `ZodError`/schema-validation boundary at 412 pixels.
- The current payload rendered the same actual component at 320 pixels without
  a render exception, displaying one product and zero below-reorder products.
- These are explicitly labeled, read-only fixture browser renders—not an
  authenticated production Studio open, touch navigation, physical Android,
  or glasses test. No model/transcription calls were made.
- The disposable account-owned app was removed afterward. Generated fixture
  assets and screenshots remain ignored rather than included in production.

The development-only renderer replay is
`artifacts/api-server/stockcheck-render-qa.mjs`; it consumes the sanitized
disposable current/legacy payload files under `generated-artifacts/`.

#### Working-app comparison

The next owner-authorized production comparison found **both apps use schema
version 2**: Court Ledger's definition revision is 1, StockCheck's is 2.
StockCheck uses field-to-field condition operands absent from Court Ledger.
These are feature differences, not evidence that StockCheck requires a data
reset or that definition revision 2 is itself incompatible.

Four regression cases passed in `artifacts/api-server/app-compatibility-qa.mjs`:

| Definition / response | Earlier validator → runtime | Repaired validator → runtime |
| --- | --- | --- |
| Court Ledger GET | accepted | accepted, definition preserved |
| Court Ledger edit | accepted | accepted, definition preserved |
| StockCheck GET | rejected as expected | accepted, definition preserved |
| StockCheck edit | rejected as expected | accepted, definition preserved |

Each case also verified synthetic records survive both response validators.
Pure no-op schema migration checks preserved the synthetic collection rows and
IDs/unrelated nested values without mutating their input. No production
migrations or writes ran; Court Ledger's private records were not queried.
A further StockCheck spot-check still returned v2, quantity 15, reorder point 5.

Browser snapshots of the actual runtime accepted both Court Ledger payload
paths (412/320 pixels), consistent with the owner's working-app observation.
StockCheck's prior exact-definition browser replay rejected the old payload
and accepted the repaired payload. These are read-only fixture renders, not
post-deployment signed-in or device tests.

A fresh public production check still served `index-B5xF3kYS.js`, with
Last-Modified `2026-11-29 01:56:22 UTC`. No publication occurred.

**Recovery:** publish the latest combined API and frontend source, let the new
release finish, open the production Library in the same account, and reopen the
existing StockCheck v2. Closing the browser cannot install unpublished fixes.
Do not repeat the saved edit, delete the app, reset tables or roll back data.
If it still fails on the new build, collect the displayed safe Diagnostic line
and use Back to Library. Post-publish authenticated reopening remains unverified.

## Verification

- Backend integration: **23 passed, 0 failed, 5 separate opt-in tests skipped**.
  New tests cover app response and query operand parity, the precommit guard,
  record/identifier preservation and exactly one new definition version.
- Historical serializer reproduction: both GET and compose lose operands with
  the old schema; both preserve valid runtime definitions with the current one.
- SDK/export: **6 passed, 0 failed**, including fresh official `.ehpk` packing.
  The official SDK and embedded simulator transport ran in a VM. This is **not**
  native simulator GUI or physical G2 verification.
- Recovery and safe diagnostic unit tests: **4 passed, 0 failed**.
- Workspace typecheck, backend build and frontend production build passed.
- One real-provider signed-in edit used the exact intended request on a
  disposable development copy. It advanced v1 to v2 once, retained the product
  values, returned valid operands and survived reload/resizing. Its pre-edit
  record ID was not captured; stable-ID evidence comes from the fixture and
  backend preservation tests, not that particular live-provider run.
- The legacy serialized response reproduced the original full error boundary
  before the recovery fix. A corrected GET recovered canonical v2 without
  another compose call.
- After the fix, a corrupted GET showed only preview recovery; Studio and
  Versions remained usable. Reload recovered v2 and the same fixture record.
- A held edit committed once and its response was deliberately aborted. Five
  extra clicks and five Enter presses produced no extra compose request.
  Checking the saved version recovered v3 with unchanged fixture data.
- Initial layout checks found separate narrow-screen overflows in conversation
  sizing, the tab list and the dashboard composer. They were corrected and
  checked individually rather than treating an earlier pass as final evidence.
- Final Studio measurements at 320, 412 and 1280 pixels found document scroll
  width equal to client width (305, 397 and 1265 respectively). All three tabs
  opened without clipping; the definition panel scrolls internally.
- Final dashboard screenshot/measurement at 320 pixels: scroll width and client
  width both 305; compose card x=16 to x=289, zero overflowing elements.
- The final recovered-request check left the original text out of the input,
  Apply disabled, and the request held in details. Explicit restoration populated
  the input without making a POST. The prior edit remained the only compose call.
- All four disposable browser apps were deleted; authenticated GETs returned
  404 and their app/version rows were absent. Cleanup did not affect other apps.

The browser fixture used a synthetic product at quantity 15, reorder point 5,
not a copied production record. All seeded apps belong to a synthetic development
account. Browser tests typed the transcript; they did **not** record Android audio.
The existing synthetic authentication account may remain; app data is cleaned up.

## Reproduction commands

```sh
pnpm --filter @workspace/api-server test
pnpm --filter @workspace/api-server test:hud
node --experimental-strip-types --test artifacts/manifest/src/lib/render-diagnostics.test.ts artifacts/manifest/src/lib/render-recovery.test.ts
node artifacts/api-server/recovery-ui-test.mjs
pnpm run typecheck
PORT=22357 BASE_PATH=/ pnpm --filter @workspace/manifest build
pnpm --filter @workspace/api-server build
```

`response-roundtrip-qa.mjs` is a historical diagnostic: it needs the local
published snapshot in Git and the ignored production-shaped schema fixture.
It does not access production itself or call a model. The normal regression
tests above are self-contained and do not require production data or Git history.

## Owner recovery

1. Publish the corrected frontend **and** backend. No database migration, new
   credentials, raised limits or new infrastructure is required.
2. Close/reopen or reload the Android page after publishing and open StockCheck.
3. Check definition v2, the saved conversation, and the product values. Do not
   repeat the edit or roll back merely to recover the display.
4. At the user's stated values, the product should not appear in Restock:
   15 is not below 5. Equality is also excluded by this user's strict `below`
   requirement.
5. If recovery appears, use **Try again** once to reload saved state. If the same
   error returns, use **Back to Library** instead of repeatedly reapplying an edit.
   If a request's outcome is uncertain, use **Check latest saved version**, not
   another Apply.
6. If an error persists, supply the safe diagnostic and loaded bundle reference.

Nothing was automatically published. The production bundle observed during this
repair was `index-B5xF3kYS.js`; the current local recovery build is `index-CuA1_ZIH.js`.
The local filename is not an expected production hash: production build
environment values can legitimately change it. Verify the published source
revision and actual saved-app behavior, not an exact match to the local hash.
Physical Android voice editing after republishing remains an owner-device check.
