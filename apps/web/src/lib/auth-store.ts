import { randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { decryptSecret, generateId, hashToken } from "./crypto.ts";
import { getDb, schema } from "./db/index.ts";

export const SESSION_COOKIE_NAME = "pf_session";
export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

export async function createUserSession(userId: string): Promise<{ token: string; expiresAt: Date }> {
  const db = await getDb();
  const token = randomBytes(32).toString("hex");
  const tokenHash = hashToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

  await db.insert(schema.authSessions).values({
    id: generateId("ses"),
    userId,
    tokenHash,
    expiresAt,
    createdAt: now
  });

  return { token, expiresAt };
}

export async function getUserBySessionToken(token: string): Promise<SessionUser | null> {
  if (!token.trim()) return null;
  const tokenHash = hashToken(token);
  const db = await getDb();
  const now = new Date();
  const rows = await db
    .select({
      id: schema.users.id,
      email: schema.users.email,
      name: schema.users.name,
      role: schema.users.role
    })
    .from(schema.authSessions)
    .innerJoin(schema.users, eq(schema.authSessions.userId, schema.users.id))
    .where(and(eq(schema.authSessions.tokenHash, tokenHash), gt(schema.authSessions.expiresAt, now)))
    .limit(1);

  return rows[0] || null;
}

export async function revokeSessionByToken(token: string): Promise<void> {
  if (!token.trim()) return;
  const db = await getDb();
  await db.delete(schema.authSessions).where(eq(schema.authSessions.tokenHash, hashToken(token)));
}

export async function resolveServerSavedKey(
  userId: string | null,
  provider: string,
  providedKey?: string
): Promise<string> {
  const trimmed = String(providedKey || "").trim();
  if (trimmed) return trimmed;
  if (!userId) return "";
  const db = await getDb();
  const rows = await db
    .select()
    .from(schema.providerKeys)
    .where(and(eq(schema.providerKeys.userId, userId), eq(schema.providerKeys.provider, provider)))
    .limit(1);
  if (!rows[0]?.encryptedKey) return "";
  try {
    return decryptSecret(rows[0].encryptedKey);
  } catch {
    return "";
  }
}
