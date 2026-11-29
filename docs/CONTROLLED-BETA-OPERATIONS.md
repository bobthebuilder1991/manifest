# Controlled beta operational settings

For the confirmed missing-table incident, read-only startup/readiness checks
and safe owner-reviewed deployment steps, see [Beta storage readiness](BETA-STORAGE-READINESS.md).

## Current gates

In production, `/api/manifest/*` is denied unless a verified Clerk identity is in `MANIFEST_BETA_TESTER_IDS`. Set the server-side Secret as comma- or newline-separated Clerk user IDs. The value is never returned by the API. Missing configuration denies all Manifest routes, including shared-app links; `/api/healthz` remains a liveness probe.

Billable operations (new generation/edit, transcription, and package builds) also require:

- `MANIFEST_BETA_BILLABLES_ENABLED=true`
- `MANIFEST_BETA_DAILY_CREDITS=<positive integer>`
- `MANIFEST_BETA_GLOBAL_DAILY_CREDITS=<positive integer>`

The current reservation weights are two credits for AI generation/edit, two for a transcription, and one for export. Credits are per authenticated owner per UTC day, with a separate global daily ceiling. Both reservations use one database transaction and atomic upserts, so parallel API instances share both caps. Per-user limits above 100 or global limits above 10,000 are rejected as unsafe configuration. Credits are conservative operation quotas, not currency, transferable balances, or a guarantee of a dollar cost. They are not refunded after an operation begins. Missing or invalid settings fail closed. The user must separately set account-level spend limits in Replit Billing; this application cannot cap unrelated hosting charges.

## Schema and safe release

The new `manifest_usage_windows` table is additive. The schema is defined in `lib/db/src/schema/manifest.ts`; do not add startup-time DDL or a deploy-build schema push. The Replit-managed production database receives the schema diff only through the user's Publish flow. Review that diff before applying it; it must create the new table without changing existing app/record tables. Do not select overwrite-data or approve any unexpected drops/renames.

App Storage is currently not configured in this project. Package archives remain on local disk/in-memory metadata until the private App Storage adapter is implemented and storage is authorized. Do not treat local files as durable in Autoscale and do not place package bytes in PostgreSQL.

## Publication steps

1. Configure the server-side Secrets above in the intended environment and add only intended Clerk tester IDs.
2. Configure Google Calendar OAuth Secrets only if beta users need their own Calendar connection. These values are not required for the offline Manifest core.
3. Configure private App Storage before claiming release downloads survive instance restarts.
4. In Publish, review deployment type, cost display, environment, and database schema diff. Stop if there is any unexpected destructive migration, spend increase or missing secret.
5. Confirm app/billing budgets in Replit Billing. Current Autoscale pricing is a base charge plus usage unless eligible included credits cover it; account-specific net costs are not known here.
6. Publish only after the beta gate and storage are verified. Recheck the live health/readiness routes and deny-anonymous/deny-non-allowlisted behavior before sharing the URL.

No production migration, publish, or billing change is performed by this document.
