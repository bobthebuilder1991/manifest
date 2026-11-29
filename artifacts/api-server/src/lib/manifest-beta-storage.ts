import { pool } from "@workspace/db";
import { logger } from "./logger";

export type BetaStorageReason = "schema_missing" | "schema_incompatible" | "permission_denied" | "database_unavailable";
export type BetaStorageStatus = { ready: true } | { ready: false; reason: BetaStorageReason };
export type StorageQuery = (text: string) => Promise<{ rows: Array<Record<string, unknown>> }>;

// Drizzle wraps driver errors in `cause`. Never log the error itself: it can
// include SQL parameters, user IDs or provider/connection details.
export function betaStorageDiagnostic(error: unknown): { reason: BetaStorageReason; sqlState?: string } {
  let current = error;
  for (let depth = 0; depth < 6 && current && typeof current === "object"; depth++) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)) {
      return { sqlState: code, reason: code === "42P01" ? "schema_missing"
        : ["42703", "42P10"].includes(code) ? "schema_incompatible"
        : code === "42501" ? "permission_denied" : "database_unavailable" };
    }
    current = (current as { cause?: unknown }).cause;
  }
  return { reason: "database_unavailable" };
}

export function reportBetaStorageFailure(operation: string, error: unknown) {
  const diagnostic = betaStorageDiagnostic(error);
  logger.error({ event: "beta_storage_failure", operation, ...diagnostic }, "Shared beta storage check failed");
  return diagnostic;
}

export function betaStorageMessage(reason: BetaStorageReason): string {
  if (reason === "schema_missing" || reason === "schema_incompatible")
    return "Beta database schema is not ready. The owner must review and apply the pending database schema through Publish. This operation was not started.";
  if (reason === "permission_denied")
    return "Beta database permissions are not ready. The owner must check deployment database access. This operation was not started.";
  return "Shared beta storage is unavailable. Retry shortly; if it persists, the owner should check deployment diagnostics. This operation was not started.";
}

const defaultQuery: StorageQuery = text => {
  const config = { text, query_timeout: 5000 };
  return pool.query(config);
};

/** Read-only initialization/probe. Production DDL belongs ONLY to Publish. */
export async function inspectBetaStorage(query: StorageQuery = defaultQuery): Promise<BetaStorageStatus> {
  try {
    await query("SELECT id, owner_id, expires_at FROM manifest_operation_leases LIMIT 0");
    await query('SELECT owner_id, "window", credits_used FROM manifest_usage_windows LIMIT 0');
    const result = await query(`
      SELECT c.relname AS table_name,
        array_agg(a.attname::text ORDER BY k.ordinality) AS key_columns
      FROM pg_constraint p
      JOIN pg_class c ON c.oid = p.conrelid
      CROSS JOIN LATERAL unnest(p.conkey) WITH ORDINALITY AS k(attnum, ordinality)
      JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = k.attnum
      WHERE p.contype = 'p' AND p.conrelid IN
        ('manifest_operation_leases'::regclass, 'manifest_usage_windows'::regclass)
      GROUP BY c.relname`);
    const keys = new Map(result.rows.map(row => [row.table_name, row.key_columns]));
    if (JSON.stringify(keys.get("manifest_operation_leases")) !== '["id"]' ||
        JSON.stringify(keys.get("manifest_usage_windows")) !== '["owner_id","window"]') {
      logger.error({ event: "beta_storage_failure", operation: "readiness", reason: "schema_incompatible" }, "Beta storage primary keys are missing or incompatible");
      return { ready: false, reason: "schema_incompatible" };
    }
    const privileges = await query(`SELECT
      (has_table_privilege(current_user, 'manifest_operation_leases', 'SELECT')
       AND has_table_privilege(current_user, 'manifest_operation_leases', 'INSERT')
       AND has_table_privilege(current_user, 'manifest_operation_leases', 'DELETE')) AS leases,
      (has_table_privilege(current_user, 'manifest_usage_windows', 'SELECT')
       AND has_table_privilege(current_user, 'manifest_usage_windows', 'INSERT')
       AND has_table_privilege(current_user, 'manifest_usage_windows', 'UPDATE')) AS usage`);
    if (privileges.rows[0]?.leases !== true || privileges.rows[0]?.usage !== true) {
      logger.error({ event: "beta_storage_failure", operation: "readiness", reason: "permission_denied" }, "Beta storage permissions are incomplete");
      return { ready: false, reason: "permission_denied" };
    }
    return { ready: true };
  } catch (error) {
    return { ready: false, reason: reportBetaStorageFailure("readiness", error).reason };
  }
}
