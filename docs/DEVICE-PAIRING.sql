-- Development/local setup reference ONLY, not a production migration script.
-- Replit Publish applies the additive development schema to managed production.
-- No changes to saved apps, records, Calendar tokens or grants.
CREATE TABLE IF NOT EXISTS manifest_device_links (
  id text PRIMARY KEY,
  code_hash text NOT NULL UNIQUE,
  secret_hash text NOT NULL,
  owner_id text,
  session_hash text UNIQUE,
  expires_at timestamptz NOT NULL,
  session_expires_at timestamptz,
  redeemed_at timestamptz,
  revoked_at timestamptz,
  microphone_consent boolean NOT NULL DEFAULT false
);
