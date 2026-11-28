import { pgTable, text, integer, jsonb, boolean, timestamp, primaryKey } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

export const manifestApps = pgTable("manifest_apps", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  category: text("category").notNull(),
  favorite: boolean("favorite").notNull().default(false),
  version: integer("version").notNull().default(1),
  spec: jsonb("spec").notNull().$type<Record<string, any>>(),
  records: jsonb("records").notNull().default({}).$type<Record<string, any>>(),
  permissions: jsonb("permissions").notNull().default([]).$type<string[]>(),
  conversation: jsonb("conversation").notNull().default([]).$type<Array<{role: "user" | "assistant"; content: string}>>(),
  shareToken: text("share_token").unique(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
export const manifestVersions = pgTable("manifest_versions", {
  appId: text("app_id").notNull().references(() => manifestApps.id, { onDelete: "cascade" }),
  version: integer("version").notNull(),
  spec: jsonb("spec").notNull().$type<Record<string, any>>(),
  note: text("note").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [primaryKey({ columns: [table.appId, table.version] })]);
export const manifestConfirmations = pgTable("manifest_confirmations", {
  token: text("token").primaryKey(),
  appId: text("app_id").notNull().references(() => manifestApps.id, { onDelete: "cascade" }),
  ownerId: text("owner_id").notNull(),
  connectionId: text("connection_id"),
  appVersion: integer("app_version"),
  payload: jsonb("payload").notNull().$type<{summary:string;start:string;end:string;eventId:string}>(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  consumed: boolean("consumed").notNull().default(false),
});
// Deliberately separate from app definitions, exports, records and model context.
export const calendarConnections = pgTable("manifest_calendar_connections", {
  ownerId: text("owner_id").primaryKey(),
  generation: text("generation").notNull(),
  subject: text("subject"),
  account: text("account"),
  credentials: text("credentials"),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
});
export const calendarOAuthStates = pgTable("manifest_calendar_oauth_states", {
  hash: text("hash").primaryKey(),
  ownerId: text("owner_id").notNull(),
  generation: text("generation").notNull(),
  browserHash: text("browser_hash").notNull(),
  verifier: text("verifier").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});
// Per-user daily generation credits. Incremented atomically so multiple API
// instances share the same hard request budget.
export const manifestUsageWindows = pgTable("manifest_usage_windows", {
  ownerId: text("owner_id").notNull(),
  window: text("window").notNull(),
  creditsUsed: integer("credits_used").notNull().default(0),
}, table => [primaryKey({ columns: [table.ownerId, table.window] })]);
export const manifestOperationLeases = pgTable("manifest_operation_leases", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});
export const insertManifestAppSchema = createInsertSchema(manifestApps);
export type ManifestAppRow = typeof manifestApps.$inferSelect;
