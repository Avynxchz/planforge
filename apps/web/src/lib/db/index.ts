import fs from "node:fs";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "./schema.ts";

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY NOT NULL,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS auth_sessions (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS provider_keys (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider TEXT NOT NULL,
    base_url TEXT NOT NULL,
    encrypted_key TEXT NOT NULL,
    key_hint TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS plans (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    guest_id TEXT,
    title TEXT NOT NULL DEFAULT 'Sesi baru',
    idea TEXT NOT NULL DEFAULT '',
    domain_pack TEXT NOT NULL DEFAULT 'auto',
    starter_id TEXT NOT NULL DEFAULT '',
    language TEXT NOT NULL DEFAULT 'Bahasa Indonesia',
    target_agent TEXT NOT NULL DEFAULT 'Antigravity',
    audience TEXT NOT NULL DEFAULT '',
    constraints TEXT NOT NULL DEFAULT '',
    brief_json TEXT,
    prd_json TEXT,
    prd_draft_json TEXT,
    roadmap_json TEXT,
    tasks_json TEXT,
    health_json TEXT,
    gates_json TEXT,
    connect_meta_json TEXT,
    status TEXT NOT NULL DEFAULT 'draft',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS plan_revisions (
    id TEXT PRIMARY KEY NOT NULL,
    plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
    note TEXT NOT NULL DEFAULT '',
    snapshot_json TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS chat_messages (
    id TEXT PRIMARY KEY NOT NULL,
    plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    patch_summary TEXT,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS rate_limits (
    key TEXT PRIMARY KEY NOT NULL,
    count INTEGER NOT NULL,
    reset_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_plans_user_updated ON plans(user_id, updated_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_revisions_plan ON plan_revisions(plan_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_chat_plan ON chat_messages(plan_id, created_at ASC)`
];

interface DbHolder {
  client: Client;
  db: LibSQLDatabase<typeof schema>;
  ready: Promise<void>;
}

const globalForDb = globalThis as unknown as { __planforgeDb?: DbHolder };

function resolveDbUrl(): string {
  const raw = process.env.PLANFORGE_DB_URL || "file:./data/planforge.db";
  if (
    process.env.NODE_ENV === "production" &&
    raw.startsWith("file:") &&
    (process.env.VERCEL === "1" || process.env.AWS_LAMBDA_FUNCTION_NAME)
  ) {
    console.warn(
      "[PlanForge DB] PLANFORGE_DB_URL masih memakai file SQLite lokal di environment serverless. Setel PLANFORGE_DB_URL=libsql://... (Turso) + PLANFORGE_DB_AUTH_TOKEN agar data tidak hilang."
    );
  }
  if (raw.startsWith("file:")) {
    const filePart = raw.slice(5);
    const abs = path.isAbsolute(filePart) ? filePart : path.resolve(process.cwd(), filePart);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    return `file:${abs.replace(/\\/g, "/")}`;
  }
  return raw;
}

function createHolder(): DbHolder {
  const url = resolveDbUrl();
  const authToken = process.env.PLANFORGE_DB_AUTH_TOKEN || undefined;
  const client = createClient({ url, authToken });
  const db = drizzle(client, { schema });
  const ready = (async () => {
    try {
      await client.execute(`PRAGMA foreign_keys = ON`);
    } catch {
      // Some remote LibSQL gateways manage foreign_keys at cluster level
    }
    for (const stmt of SCHEMA_STATEMENTS) {
      await client.execute(stmt);
    }
    const cols = await client.execute(`PRAGMA table_info(plans)`);
    const colNames = new Set(cols.rows.map((r) => String(r.name ?? r[1] ?? "")));
    if (!colNames.has("guest_id")) {
      await client.execute(`ALTER TABLE plans ADD COLUMN guest_id TEXT`);
    }
    if (!colNames.has("prd_draft_json")) {
      await client.execute(`ALTER TABLE plans ADD COLUMN prd_draft_json TEXT`);
    }
    await client.execute(`CREATE INDEX IF NOT EXISTS idx_plans_guest_updated ON plans(guest_id, updated_at DESC)`);
  })();
  const holder: DbHolder = { client, db, ready };
  ready.catch(() => {
    if (globalForDb.__planforgeDb === holder) {
      delete globalForDb.__planforgeDb;
    }
  });
  return holder;
}

export async function getDb(): Promise<LibSQLDatabase<typeof schema>> {
  if (!globalForDb.__planforgeDb) {
    globalForDb.__planforgeDb = createHolder();
  }
  await globalForDb.__planforgeDb.ready;
  return globalForDb.__planforgeDb.db;
}

export async function getDbClient(): Promise<Client> {
  if (!globalForDb.__planforgeDb) {
    globalForDb.__planforgeDb = createHolder();
  }
  await globalForDb.__planforgeDb.ready;
  return globalForDb.__planforgeDb.client;
}

export { schema };
