import { pgTable, text, timestamp, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

// Only credential hashes are persisted. This table never contains app records,
// transcripts, Google credentials, a plaintext pairing secret or bearer token.
export const manifestDeviceLinks = pgTable("manifest_device_links", {
  id: text("id").primaryKey(),
  codeHash: text("code_hash").notNull().unique(),
  secretHash: text("secret_hash").notNull(),
  ownerId: text("owner_id"),
  sessionHash: text("session_hash").unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  sessionExpiresAt: timestamp("session_expires_at", { withTimezone: true }),
  redeemedAt: timestamp("redeemed_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  microphoneConsent: boolean("microphone_consent").notNull().default(false),
});
export const insertManifestDeviceLinkSchema = createInsertSchema(manifestDeviceLinks);
export type ManifestDeviceLink = typeof manifestDeviceLinks.$inferSelect;
