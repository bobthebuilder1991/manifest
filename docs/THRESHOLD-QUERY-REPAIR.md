# Threshold meanings, executed answers and browser compatibility

## Reported production behavior

The original sale succeeded, then a contextual addition succeeded but returned an
all-products list instead of answering the follow-up. A separate navigation/query
opened a saved Restock screen whose definition described zero stock, not the
per-record reorder threshold.

Concrete implementation gaps:

- List reads produced field dumps prefixed by "Command completed", not a concise
  result explaining the actual comparison.
- Query filters were always ANDed with saved view filters. Adding a per-record
  comparison to a zero-only saved view therefore could not recover nonzero rows.
- Definitions could describe a shared computed status with independently authored
  filters, without an explicit common semantic contract for list and count.
- The API condition contract omitted `valueField`, despite its runtime support.
  The generated contract now preserves this operand for manual Apply requests.

The original production model plans were not retained. These code findings and
the disposable reproductions do not reconstruct their exact historical JSON.

## Implemented behavior

Collections may declare typed named `predicates`, each with a condition. Lists
and aggregate blocks reference a predicate by stable `predicateId`, giving both
one default meaning. Validation checks references, operand types and contradictory
same-field filters. Old definitions remain valid without these optional fields.
The authoring prompt explicitly distinguishes row-specific boundaries from zero
and requires accurate list/count explanations. It is still model interpretation,
not a proof that all possible prose and generated definitions are semantically
correct.

Runtime planners use the current question and canonical fields, not static screen
text or a stale aggregate as proof of an answer. Explicit
`query.replaceFilters:true` temporarily replaces saved view filters; the default
remains AND for compatibility. Ownership and visibility checks remain in force:
view filters are not authorization boundaries. Clear restores saved filters.
The temporary override is visible and editable in hosted and exported controls.

A query gets a validated read step if omitted, within the existing eight-step
limit. Execution formats factual language from actual matching counts, field labels,
current values, executed filters, and bounded row previews. This includes an
explicit no-match sentence. Mutate-then-query answers use post-mutation records.
The model does not generate the final query answer, and no extra answering-model
call is added. Confirmation, locked writes, fingerprints, replay and undo remain.

The common query, predicate, answer and host-detection code is included in fresh
standalone source exports. Existing exported packages do not update themselves.

## Existing StockCheck: explicit owner edit required

No existing user app definition or records were changed. Runtime can temporarily
answer a threshold question correctly without silently rewriting a saved screen.
Its old static explanation and aggregate can remain zero-only until the owner edits
the definition.

After republishing, open StockCheck, find **Change it by talking** (the design-edit
box, not **Use this app by talking or typing**) and send:

> Fix the Restock screen: a product needs restocking when its quantity is at or
> below its own reorder point, not just at zero. Make its list, count and
> explanation agree. Keep all existing data and controls.

This exact plain-language edit passed against a disposable saved legacy
definition with preserved records. It does not require JSON, identifiers or
technical schema terms. Review the updated definition and records; version history
and rollback remain available.

## Verification on 2026-11-29

### Real provider, real owner-scoped services and disposable database apps

The seven-case matrix passed **7/7**, including a rerun with a neutral app
description that did not tell the model the legacy view was incorrect:

1. Original unchanged sale: 20 minus 17 becomes 3; Orange Juice and Flour match
   their individual thresholds, Water does not.
2. Exact contextual follow-up:
   "Actually, we found another case with 12 bottles in it. Add those back and let
   me know if we're still running low" — 3 becomes 15; answer identifies Flour,
   not the now-sufficient Orange Juice or Water.
3. Exact "Are we running low on anything right now? Take me to the restock screen"
   — correct navigation and threshold answer despite a saved zero-only default.
   Saved definition and collection data remain unchanged.
4. All products sufficient — explicit no-match answer about per-row thresholds.
5. Conversational edit of a disposable legacy screen — list and count share the
   corrected condition; all existing records remain intact.
6. Unrelated service queue — elapsed time exceeds each job's own budget; excludes
   both equality and in-budget records.
7. Novel lab buffer app generation — positive-but-low and equality cases produce
   matching list and count through the declared per-solution minimum.

Two further focused live checks passed **2/2**, removing technical-schema hints
from the creation and edit requests. The plain edit above and ordinary lab
monitor request still generated correct shared conditions and preserved data.
These are additional checks, not nine distinct feature categories.

Reports:

- `generated-artifacts/threshold-acceptance-report.json`
- `generated-artifacts/threshold-authoring-acceptance-report.json`

Each run deleted only its three disposable apps. The harness exercises services
and response schemas, not production beta-credit admission middleware or native
audio. Real calls used the existing configured provider; no new service or
increased spending limit was configured.

### Automated deterministic checks

- Runtime suite: **98 passed, 0 failed**, including eight new semantic-query/host
  cases: nonzero/equality/no-match boundaries, post-action answers, undo, legacy
  filter overrides, predicate validation, migration preservation, unrelated
  attainment logic and transport detection.
- Backend integration: **20 passed, 0 failed; 5 separately opt-in tests skipped**.
- SDK/export: **6 passed, 0 failed**, including actual SDK payload/embedded
  simulator transport checks and fresh official `.ehpk` packing. Exported/shared
  executors agree on row-field comparisons, adjustments and query answers.
- Microphone option tests: **3 passed, 0 failed**.
- Workspace typecheck and frontend/API production builds passed. Existing
  nonfatal sourcemap, annotation and bundle-size warnings remain.

The SDK/export fixture initially lacked a host transport marker and was correctly
blocked by the new guard. Its host fixture was corrected, and a separate
ordinary-browser assertion now proves zero native startups before the passing run.

### Signed-in browser regression

One pass with a disposable synthetic account/app:

- At 412x915: no horizontal overflow or squeezed runtime columns.
- Original command review: quantity remained 20 before confirmation.
- Real confirmed execution: quantity 3; answer named Orange Juice's quantity and
  reorder point, excluded Water, contained no raw JSON or duplicated success text.
- Real Apply request retained `replaceFilters:true` and `valueField:reorder_point`.
- Reload retained quantity, the temporary override and the row-field comparison.
- Ordinary-browser Connect G2 did not call native startup; it explained the host
  requirement, and manual navigation still worked.
- At 1280x900: no horizontal overflow or squeezed nested grid.
- Authenticated disposable-app deletion returned 204; subsequent lookup returned
  404. Browser was left on Dashboard. The synthetic auth account remains.

Planning in this browser pass was a fixture; execution, filtering, persistence,
reload and deletion were real authenticated requests. The live provider evidence
above is separate. No audio was recorded in this pass.

## Mobile layout and SDK startup, separately

RuntimePlayer nested another viewport-driven two-column grid inside Studio.
It now stacks HUD/commands and controls, with explicit minimum-width and wrapping
protection. Emulated phone/desktop layouts passed; the user's physical Android
device was not retested here.

An included SDK module or SDK bridge object is not proof of an Even host.
Hosted connect now checks actual host transport before importing/starting the
native adapter; standalone connect applies the same guard. Flutter and official
simulator/Tauri transports are recognized. A missing host does not change records
or disable browser microphone, typed input or manual controls. The friendly
explanation still uses the generic bridge-error styling in the hosted panel.
Transport presence does not prove physical hardware or permission.

## Release boundary and next test

No automatic publication, GitHub push, migration or modification of original user
apps occurred. Republish current frontend/API and refresh the client. Discard
stale pending plans. Correct StockCheck through its explicit edit box, then first
retry the read-only status/navigation question. Reload to verify persistence.
Do not blindly repeat a sale or addition against real stock: it is a new mutation,
not a replay of the old test. Use a disposable app for numeric scenarios, or review
the actual current balance and confirm only an intended real inventory change.

The eight-step, 70,000-character and normally first-100-record context bounds
remain. Physical G2, native simulator rendering/voice and a new Android microphone
capture are not claimed. Standalone language planning still needs its optional
online companion service; `.ehpk` alone does not provide it.

Reproduction (live calls require explicit opt-in):

```sh
RUN_LIVE_SEMANTIC_TESTS=1 SEMANTIC_SUITE=thresholds \
  node artifacts/api-server/semantic-acceptance.mjs

RUN_LIVE_SEMANTIC_TESTS=1 SEMANTIC_SUITE=thresholds THRESHOLD_CASES=authoring \
  node artifacts/api-server/semantic-acceptance.mjs
```
