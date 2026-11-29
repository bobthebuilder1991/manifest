# Multi-intent relative record commands

## Reported failure and reproduced cause

The user reported successful Android browser transcription, then a 422 rejection
for: “We just sold 17 bottles of Orange Juice. Update my inventory and show me
which products need restocking.”

A real-provider reproduction using disposable inventory reproduced the same rejection:
the model correctly selected the stable record ID and proposed quantity 3, but used
`{action:"query",collectionId:"products",query:...}`. Runtime queries require an
existing collection-list **blockId**, not collectionId. The flat optional-field action
schema previously shown to the provider admitted this combination; the authoritative
refinements rejected it. Atomic validation prevented any inventory write.

Production request logs confirm successful transcription followed by a runtime-plan
422. They do not contain the original raw model plan, so the exact historical
production JSON cannot be reconstructed or claimed identical to the reproduction.

## Changes

- Shared action-specific planner JSON schema replaces the flat transport schema in
  both hosted and standalone planner instructions. JSON-object provider responses
  remain untrusted and are validated locally; this is not a claim of provider-side
  strict JSON-schema enforcement.
- A legacy collection-scoped query is losslessly normalized only when exactly one
  visible list exists on the selected screen. Ambiguous mappings fail closed.
- `recordAdjust` applies bounded finite signed deltas to declared numeric fields on
  an existing stable record ID. No expressions, code evaluation, new fields, or
  implicit coercion. Existing-ID matching uses identifying field values; duplicate
  or mismatched targets require clarification before mutation.
- Numeric filters support `valueField`, comparing two declared numeric fields on
  the same current row. A literal operand and field operand cannot both be supplied.
- Mutate-then-show instructions use post-mutation query/read state. Explicitly
  requested sequencing is retained. `<` and `<=` are distinguished explicitly.
- Review labels are computed from canonical state and show before/after values;
  signed adjustments are also displayed separately. Confirmation, transactional
  ownership checks, stale-state rejection, replay receipts and grouped undo remain.
- New submissions and failed executions clear the previous success status.
- Collection read results use bounded, readable field labels rather than raw
  record JSON, internal IDs and revision metadata.
- Shared executor, comparison filters, planner instructions and readable filter
  controls are carried into standalone source exports.
- Validation diagnostics log only fixed stage names and issue codes, never commands,
  plans, stored records, transcripts, audio, or provider bodies.

## Verification

- Shared runtime suite: **87 passed, 0 failed**. Includes exact 20−17 scenario,
  per-record thresholds, unrelated study and habit apps, ambiguous names and list
  targets, invalid arithmetic/fields/IDs, confirmation, no partial writes, replay,
  serialization and undo.
- Backend integration: **19 passed, 0 failed, 5 opt-in live tests skipped**.
  A disposable database app exercised canonical state, confirmation rejection,
  cross-user denial, persisted quantity 3, post-mutation results, replay and undo.
- SDK/export suite: **6 passed, 0 failed**. Integration tests also officially packed
  generated .ehpk files and compared relative arithmetic/query results from the
  exported runtime to the hosted executor.
- Full workspace typecheck and frontend/backend production builds passed.
  Existing frontend sourcemap/annotation/large-chunk warnings remain non-fatal.

### Real provider versus fixtures

Five explicitly invoked live-provider requests used only disposable in-memory
records, never the user's saved inventory:

1. Baseline exact command: reproduced rejection from collection-scoped query.
2. Repaired exact command: `recordAdjust quantity:-17`, review 20→3, numeric
   quantity ≤ each row's reorder point, result contains Orange Juice at 3 and
   excludes stocked Water.
3. Duplicate Orange Juice records: returned clarification, zero actions.
4. Unrelated study request: arithmetic was correct, but inspection caught `lte`
   where the phrase meant strict `lt`; comparison guidance was strengthened.
5. Study retest with an equality-boundary record: correct `lt`, Physics 9→5,
   excluded both stocked/out-of-range Biology and equality-boundary Chemistry.

Default automated suites use fixture planning. Their passing results are not
additional live-provider calls. Browser testing uses fixture interpretation with
real authenticated execution and persistence; it is not Android microphone testing.

### Signed-in mobile-sized browser regression

At 412×915 using a disposable Clerk account and a new disposable inventory app:
review displayed 20→3 and −17; canonical state remained 20 before confirmation.
Real execution returned 200, navigated to Stock, persisted Orange Juice 3 and Water
50, and showed only the restocking product. Reload retained data and the readable
“Field: Reorder point” comparator. A subsequent intercepted planning 422 showed
the error without the old “Command completed” status. Real manual Undo restored
20/50. The disposable app was deleted and its subsequent GET returned 404.
Planner responses were fixtures; execute, persistence, reload and undo were real.

The first fixture-seeding attempt exposed a bundled pino worker-resolution issue,
not an app-runtime failure. Browser QA used a temporary launcher workaround.
The checked-in seed now externalizes pino; its subsequent create/plan/delete smoke
test passed with zero provider calls.

Reproduction commands (real provider usage; explicit opt-in):

```sh
RUN_LIVE_RUNTIME_REPRO=1 node artifacts/api-server/runtime-multi-intent-repro.mjs
RUN_LIVE_RUNTIME_REPRO=1 REPRO_AMBIGUOUS=1 node artifacts/api-server/runtime-multi-intent-repro.mjs
RUN_LIVE_RUNTIME_REPRO=1 REPRO_DOMAIN=study node artifacts/api-server/runtime-multi-intent-repro.mjs
```

## Deployment and device boundary

No automatic publish and no changes to saved user applications or records.
The owner must republish the current workspace frontend and API together.
No schema migration, database reset, new credentials or increased usage limits
are required. Existing pending plans should be discarded and re-reviewed.

After republishing, refresh Android Chrome, verify current saved stock, repeat
the original command, inspect the signed adjustment and before/after values,
then explicitly confirm. Reload to verify persistence. If stock is no longer 20,
the adjustment must use its actual current value rather than assume 3.

Physical G2 and native simulator voice testing are not claimed. Standalone local
voice service remains opt-in and online; the packaged .ehpk alone cannot run it.
