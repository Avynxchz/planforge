import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").notNull().default("member"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull()
});

export const authSessions = sqliteTable("auth_sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull()
});

export const providerKeys = sqliteTable("provider_keys", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(),
  baseUrl: text("base_url").notNull(),
  encryptedKey: text("encrypted_key").notNull(),
  keyHint: text("key_hint").notNull().default(""),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull()
});

export const plans = sqliteTable("plans", {
  id: text("id").primaryKey(),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  guestId: text("guest_id"),
  title: text("title").notNull().default("Sesi baru"),
  idea: text("idea").notNull().default(""),
  domainPack: text("domain_pack").notNull().default("auto"),
  starterId: text("starter_id").notNull().default(""),
  language: text("language").notNull().default("Bahasa Indonesia"),
  targetAgent: text("target_agent").notNull().default("Antigravity"),
  audience: text("audience").notNull().default(""),
  constraints: text("constraints").notNull().default(""),
  briefJson: text("brief_json"),
  prdJson: text("prd_json"),
  prdDraftJson: text("prd_draft_json"),
  roadmapJson: text("roadmap_json"),
  tasksJson: text("tasks_json"),
  healthJson: text("health_json"),
  gatesJson: text("gates_json"),
  connectMetaJson: text("connect_meta_json"),
  status: text("status").notNull().default("draft"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull()
});

export const planRevisions = sqliteTable("plan_revisions", {
  id: text("id").primaryKey(),
  planId: text("plan_id")
    .notNull()
    .references(() => plans.id, { onDelete: "cascade" }),
  note: text("note").notNull().default(""),
  snapshotJson: text("snapshot_json").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull()
});

export const chatMessages = sqliteTable("chat_messages", {
  id: text("id").primaryKey(),
  planId: text("plan_id")
    .notNull()
    .references(() => plans.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  content: text("content").notNull(),
  patchSummary: text("patch_summary"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull()
});

export const rateLimits = sqliteTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: integer("reset_at").notNull()
});

export type UserRow = typeof users.$inferSelect;
export type PlanRow = typeof plans.$inferSelect;
export type ProviderKeyRow = typeof providerKeys.$inferSelect;
export type ChatMessageRow = typeof chatMessages.$inferSelect;
