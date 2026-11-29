# Informal language acceptance

## Product requirement

Natural informal language is a core Manifest requirement across generated apps,
creation, editing, runtime operation and navigation. Interpretation must handle
slang, colloquialisms, fillers, grammatical/spelling errors, indirect requests,
self-corrections, negation, contextual references, paraphrases and multiple intents.
Users must not learn a command grammar, provide internal identifiers, or simplify
their wording to compensate for invalid generated artifacts.

## Implementation

One shared semantic-language policy is used by authoring/editing and hosted/exported
runtime planners. Input is not routed by keywords or examples. Meaning is grounded
in the canonical app schema, active screen, bounded owner-scoped records and context.
Runtime effects still go through strict allowlisted validation and explicit review.
Clarification is for material intent ambiguity, not informal phrasing.

Accepted runtime operations store only app-local target IDs and screen/control
focus, not raw speech. A later contextual reference can resolve that accepted target.
The model receives the target's current declared fields only. Manual mutations
clear stale focus. Unknown/deleted/hidden targets do not become implicit permissions.
Undo and record isolation remain intact.

Malformed/invalid runtime artifacts get one internal repair attempt using the
**unchanged original request** and canonical context. The completion ceiling remains
8,192 total tokens (two attempts capped at 4,096 each); production concurrency,
daily credit limits and permission checks were not raised or removed. Provider failures are not
automatically retried. Final technical errors say nothing changed and allow retrying
the same request; they do not demand formal syntax, rephrasing or smaller requests.
Authoring already had validated repair; its language policy and errors are aligned.

## Live-provider results

Command:

```sh
RUN_LIVE_SEMANTIC_TESTS=1 node artifacts/api-server/semantic-acceptance.mjs
```

Executed on 2026-11-29. **9 passed, 0 failed.** These were actual provider/service
calls using three disposable development database apps—not fixture interpretations.
The harness exercised owner-scoped services and API response schemas, not a newly
recorded signed-in browser journey or the deployed beta admission/credit middleware.
The apps were removed after testing. Existing user/demo apps were not changed.
Real provider calls may incur usage; rerunning requires explicit opt-in.

| Case | Observed result |
|---|---|
| Original StockCheck utterance unchanged | Orange Juice 20→3; row-specific restocking query included Orange Juice and Flour, excluded Water |
| Indirect sale: “went out the door… get the numbers straight…” | Same correct adjustment and query without a command template |
| Disfluency/self-correction: “sold 7, nah make that 17… dont touch the water” | Final corrected amount used; Water unchanged |
| Follow-up: “knock another two off that one…” | Accepted app-local focus resolved Orange Juice 3→1 |
| Indirect navigation: “leave the numbers alone… chuck me back…” | Correct product screen, no record changes |
| Two plausible Orange Juice records | Clarification, zero actions, no record changes |
| Unrelated habit app: “a couple more… still aint hit the weekly target…” | Reading 1→3; excluded equality-boundary completed habit |
| Informal creation: “yo… lil trail thing… count markers… time… jot a route note” | Valid editable multi-feature app, not a clarification about wording |
| Informal edit: “nice, keep all that… markers per minute… dont wipe my stuff” | Added rate calculation, preserved old controls and stored values |

Every runtime plan was checked for no record writes before confirmation. Mutating
plans rejected unconfirmed execution. Confirmed executions persisted real records;
replaying the token did not double-apply.

Machine-readable evidence:
`generated-artifacts/semantic-acceptance-report.json`.

## Fixture and build checks

- Shared runtime: **90 passed, 0 failed**.
- Backend integration: **20 passed, 0 failed, 5 separate opt-in tests skipped**.
- SDK/export checks: **6 passed, 0 failed**.
- Full workspace typecheck and frontend/backend production builds passed.
- A fresh standalone source export installed and built, including its optional
  Node voice service with the shared semantic policy, focus and bounded repair.
- Fixture tests verified malformed-first/valid-second repair, two-invalid fail-closed
  behavior, no guessing after genuine ambiguity, exact input preservation, clearing
  stale manual focus, app-local context and existing security/undo/export parity.

The default suites' skipped live tests do not negate the separately executed live
matrix above. Conversely, fixture passes must not be counted as live provider calls.

## Remaining boundaries

This is tested coverage, not a guarantee of infallible interpretation of every
possible utterance. Runtime plans remain capped at eight steps; model context is
bounded to 70,000 serialized characters and normally 100 records per collection,
with an accepted focus record supplied separately. Requests exceeding these system
limits remain a scaling gap—not a user wording problem.

External runtime tools such as Calendar writes remain unavailable; the existing
Calendar panel still requires authorization and explicit write confirmation.
Standalone language processing needs its opt-in online companion service.

No new Android-device capture, physical G2 microphone, native simulator voice, or
production retest was performed in this pass. No automatic publish or GitHub push
occurred. The owner must republish the current frontend/API and refresh the client
to use this revision in production.
