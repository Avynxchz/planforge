import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { and, eq, isNull } from "drizzle-orm";
import { encryptSecret, generateId, hashPassword, maskApiKey, verifyPassword } from "../crypto.ts";

async function withTempDb(fn: () => Promise<void>) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pf-v2-p3-"));
  const dbFile = path.join(tmpDir, "phase3.db");
  const prevUrl = process.env.PLANFORGE_DB_URL;
  process.env.PLANFORGE_DB_URL = `file:${dbFile.replace(/\\/g, "/")}`;
  delete (globalThis as Record<string, unknown>).__planforgeDb;

  try {
    await fn();
  } finally {
    try {
      const { getDbClient } = await import("../db/index.ts");
      const client = await getDbClient();
      client.close();
    } catch {
      // ignore close errors
    }
    delete (globalThis as Record<string, unknown>).__planforgeDb;
    if (prevUrl === undefined) delete process.env.PLANFORGE_DB_URL;
    else process.env.PLANFORGE_DB_URL = prevUrl;
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 80 });
    } catch {
      // Windows may briefly retain SQLite handle
    }
  }
}

test("phase3 auth: creates session token, resolves user, and revokes cleanly", async () => {
  await withTempDb(async () => {
    const { getDb, schema } = await import("../db/index.ts");
    const { createUserSession, getUserBySessionToken, revokeSessionByToken } = await import("../auth-store.ts");

    const db = await getDb();
    const now = new Date();
    const userId = generateId("usr");
    const pwdHash = hashPassword("PlanForge#2026");

    await db.insert(schema.users).values({
      id: userId,
      email: "dev@planforge.id",
      name: "Dev PlanForge",
      passwordHash: pwdHash,
      role: "member",
      createdAt: now,
      updatedAt: now
    });

    assert.equal(verifyPassword("PlanForge#2026", pwdHash), true);
    assert.equal(verifyPassword("wrong-pass", pwdHash), false);

    const { token, expiresAt } = await createUserSession(userId);
    assert.equal(token.length, 64);
    assert.ok(expiresAt.getTime() > Date.now());

    const active = await getUserBySessionToken(token);
    assert.ok(active);
    assert.equal(active.id, userId);
    assert.equal(active.email, "dev@planforge.id");
    assert.equal(active.name, "Dev PlanForge");

    assert.equal(await getUserBySessionToken("invalid-token-000"), null);

    const other = await createUserSession(userId);
    await revokeSessionByToken(token);
    await revokeSessionByToken(token);
    assert.equal(await getUserBySessionToken(token), null);
    assert.equal((await getUserBySessionToken(other.token))?.id, userId);
    await db.update(schema.authSessions).set({ expiresAt: new Date(0) }).where(eq(schema.authSessions.userId, userId));
    assert.equal(await getUserBySessionToken(other.token), null);
  });
});

test("phase3 key vault: AES-256-GCM saved key resolves only for owner and prefers explicit key", async () => {
  await withTempDb(async () => {
    const { getDb, schema } = await import("../db/index.ts");
    const { resolveServerSavedKey } = await import("../auth-store.ts");

    const db = await getDb();
    const now = new Date();
    const userA = generateId("usr");
    const userB = generateId("usr");

    await db.insert(schema.users).values([
      {
        id: userA,
        email: "a@planforge.id",
        name: "User A",
        passwordHash: hashPassword("secretA123"),
        createdAt: now,
        updatedAt: now
      },
      {
        id: userB,
        email: "b@planforge.id",
        name: "User B",
        passwordHash: hashPassword("secretB123"),
        createdAt: now,
        updatedAt: now
      }
    ]);

    const secretNvidiaKey = "nvapi-vault-secret-998877665544";
    await db.insert(schema.providerKeys).values({
      id: generateId("key"),
      userId: userA,
      provider: "nvidia",
      baseUrl: "https://integrate.api.nvidia.com/v1",
      encryptedKey: encryptSecret(secretNvidiaKey),
      keyHint: maskApiKey(secretNvidiaKey),
      updatedAt: now
    });

    // Owner with blank input gets decrypted server vault key
    assert.equal(await resolveServerSavedKey(userA, "nvidia", ""), secretNvidiaKey);

    // Explicit key always takes precedence over vault
    assert.equal(await resolveServerSavedKey(userA, "nvidia", "nvapi-override-111"), "nvapi-override-111");

    // Different user & guest cannot read User A's encrypted key
    assert.equal(await resolveServerSavedKey(userB, "nvidia", ""), "");
    assert.equal(await resolveServerSavedKey(null, "nvidia", ""), "");
  });
});

test("phase3 multi-session isolation: separates User A, User B, and Guest plans cleanly", async () => {
  await withTempDb(async () => {
    const { getDb, schema } = await import("../db/index.ts");
    const db = await getDb();
    const now = new Date();

    const userA = generateId("usr");
    const userB = generateId("usr");
    await db.insert(schema.users).values([
      {
        id: userA,
        email: "owner-a@planforge.id",
        name: "Owner A",
        passwordHash: hashPassword("secretA123"),
        createdAt: now,
        updatedAt: now
      },
      {
        id: userB,
        email: "owner-b@planforge.id",
        name: "Owner B",
        passwordHash: hashPassword("secretB123"),
        createdAt: now,
        updatedAt: now
      }
    ]);

    const planA1 = generateId("pln");
    const planA2 = generateId("pln");
    const planB1 = generateId("pln");
    const planGuest = generateId("pln");
    const guestId = generateId("guest");

    await db.insert(schema.plans).values([
      {
        id: planA1,
        userId: userA,
        title: "Project A - POS FnB",
        idea: "POS dan QR Menu FnB",
        domainPack: "pos-fnb",
        prdJson: JSON.stringify({ title: "POS FnB" }),
        createdAt: now,
        updatedAt: now
      },
      {
        id: planA2,
        userId: userA,
        title: "Project A2 - Game 3D",
        idea: "Game 3D Survival Browser",
        domainPack: "game-3d",
        prdJson: null,
        createdAt: now,
        updatedAt: now
      },
      {
        id: planB1,
        userId: userB,
        title: "Project B - Booking Padel",
        idea: "Booking Lapangan Padel",
        domainPack: "booking-rental",
        createdAt: now,
        updatedAt: now
      },
      {
        id: planGuest,
        userId: null,
        guestId,
        title: "Guest Draft",
        idea: "Ide Guest",
        domainPack: "auto",
        createdAt: now,
        updatedAt: now
      }
    ]);

    const rowsA = await db.select().from(schema.plans).where(eq(schema.plans.userId, userA));
    assert.equal(rowsA.length, 2);
    assert.ok(rowsA.some((r) => r.id === planA1 && r.prdJson !== null));
    assert.ok(rowsA.some((r) => r.id === planA2 && r.prdJson === null));

    const rowsB = await db.select().from(schema.plans).where(eq(schema.plans.userId, userB));
    assert.equal(rowsB.length, 1);
    assert.equal(rowsB[0].id, planB1);

    const rowsGuest = await db.select().from(schema.plans).where(isNull(schema.plans.userId));
    assert.equal(rowsGuest.length, 1);
    assert.equal(rowsGuest[0].id, planGuest);

    // Cross-owner query returns empty
    const crossRead = await db
      .select()
      .from(schema.plans)
      .where(and(eq(schema.plans.id, planA1), eq(schema.plans.userId, userB)));
    assert.equal(crossRead.length, 0);

    const { verifyOwnedPlan } = await import("../plan-history.ts");
    const identities: { user: string | null; guest: string | null; visible: string[] }[] = [
      { user: userA, guest: null, visible: [planA1, planA2] },
      { user: userB, guest: null, visible: [planB1] },
      { user: null, guest: guestId, visible: [planGuest] },
      { user: userA, guest: guestId, visible: [planA1, planA2] },
      { user: null, guest: null, visible: [] }
    ];
    for (const { user, guest, visible } of identities) {
      for (const id of [planA1, planA2, planB1, planGuest]) {
        const row = await verifyOwnedPlan(id, user, guest);
        assert.equal(row?.id ?? null, visible.includes(id) ? id : null);
      }
    }
  });
});
