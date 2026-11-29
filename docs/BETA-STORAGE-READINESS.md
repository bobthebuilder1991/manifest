# Beta storage readiness and production recovery

## Confirmed cause — 2026-11-28

The authorized tester's compose requests returned 503 after the beta settings
were enabled. Read-only schema inspection found both `manifest_operation_leases`
and `manifest_usage_windows` missing from development and production, despite
their definitions already being in Drizzle source. Source code alone does not
apply the database schema.

The production telemetry investigation found compose 503 responses at
14:00:10 and 14:05:35 UTC. The old handler discarded underlying SQL errors, so
the original live SQLSTATE is unavailable. Missing-table SQLSTATE 42P01 is
reproduced by the regression fixture, not claimed as captured in those logs.

The first failing operation was the lease-table access, before generation and
before reserving usage credits. The old readiness endpoint only used `SELECT 1`.
Database connectivity is not proof that required schema/constraints exist.

## Safe repair prepared in this workspace

- Applied the existing Drizzle schema using the development-only push command.
- Confirmed Publish's read-only schema diff contains exactly two CREATE TABLE
  statements: the lease table and usage table. No drops, truncations, removed
  columns or structural data loss were reported.
- Added read-only startup validation and production `/api/readyz` validation
  for required columns, primary keys and database role privileges.
- Changed the API artifact's configured production startup check to
  `/api/readyz`. `/api/healthz` remains a liveness endpoint.
- Added safe structured diagnostics: operation, classified reason and SQLSTATE
  only. SQL, parameters, connection strings, tokens and user identifiers are
  not included. Schema failures return an actionable Publish instruction.
- Kept database-backed atomic per-user/global quotas, advisory-lock-protected
  shared concurrency and fail-closed behavior. No in-memory production fallback.

**No runtime/startup/build DDL was added.** Production schema initialization
must happen through Replit's owner-reviewed Publish flow, not self-healing SQL.
Existing application records and spending-limit configuration were not changed.

## Owner deployment steps

1. Open Publishing and review the update's database schema diff.
2. It should create `manifest_operation_leases` and `manifest_usage_windows`
   only, including their primary keys. Stop on any unexpected drop, rename,
   truncate, data overwrite or cost/capacity increase.
3. Keep existing Clerk/authentication, production tester allowlist, master
   usage switch and current daily/global credit limits unchanged.
4. Do not select overwrite production data or reset any database.
5. Publish the code and approved additive schema update. This was NOT done
   automatically by the agent.
6. Check `/api/readyz`: expect HTTP 200 with `status: ready`. It must return
   503 if beta storage is unavailable; `/api/healthz` alone is insufficient.
7. Sign in as the allowed tester and explicitly retry one intended operation.
   A real generation/transcription request may consume quota and provider
   usage. No such live call was made during the repair.

If readiness fails, inspect structured `beta_storage_startup` and
`beta_storage_failure` events. `schema_missing`/`schema_incompatible` requires
reviewing the Publish diff; `permission_denied` requires reviewing deployment
database access, not transferring table ownership away from `neondb_owner`.
`database_unavailable` requires connection/service investigation. Never bypass
the checks to make an unhealthy instance accept billable operations.

## Regression command

```sh
pnpm --filter @workspace/api-server run test:beta:integration
```

Run this only against development. It creates an isolated uniquely named test
schema, clones the two empty control-table structures, uses separate connection
pools/HTTP servers to model API instances, then removes only that test schema.
It does not call an LLM, transcribe audio, pack releases or modify app records.

Prior GitHub source and downloadable archives predate this repair unless
separately updated. No automatic publication, archive regeneration or limit
increase is part of this fix.

## Verification actually completed

- Beta storage integration runner: **14 passed, 0 failed** (includes its parent
  test and 13 subtests). Covers read-only schema/privilege readiness, missing
  tables/columns/primary key, HTTP readiness failure/recovery, disabled settings,
  two independent HTTP servers accepting only two of 16 same-user requests,
  12-of-20 global concurrency, expiry/release, and concurrent quota atomicity.
- Existing beta policy unit suite: **3 passed, 0 failed**.
- Existing API suite: **15 passed, 0 failed, 4 live-model tests skipped**.
- Shared runtime suite: **37 passed, 0 failed**.
- Total above: **69 passed, 0 failed, 4 skipped**. No live provider call.
- Workspace typecheck and full production build: **passed**.
- Built production-mode loopback smoke: **4/4 passed** (health/readiness 200;
  anonymous protected status/apps 401). Startup read-only validation completed.
- Existing four saved apps retained the same versions, definitions and records:
  aggregate integrity hashes matched before and after in both environments.
- The Publish diff was inspected after the development-only schema update:
  exactly two additive table creations, no destructive changes or warnings.

This validates code and production-mode behavior on the development database
and isolated fixtures. The public deployment was not republished; its schema
application, real tester retry and real AI response remain unverified.
