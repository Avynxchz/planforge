import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { validateBaseUrl } from "../ai/providers.ts";
import { decryptSecret, encryptSecret, generateId } from "../crypto.ts";
import {
  formatSafeServerError,
  isLocalFsBridgeAllowed,
  safeReadJsonFile,
  sanitizeSvgMarkup
} from "../security.ts";

async function withTempDb(fn: () => Promise<void>) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pf-v2-sec-"));
  const dbFile = path.join(tmpDir, "sec.db");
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

function withEnv(overrides: Record<string, string | undefined>, fn: () => void) {
  const prev: Record<string, string | undefined> = {};
  for (const key of Object.keys(overrides)) {
    prev[key] = process.env[key];
    if (overrides[key] === undefined) delete process.env[key];
    else process.env[key] = overrides[key];
  }
  try {
    fn();
  } finally {
    for (const key of Object.keys(overrides)) {
      if (prev[key] === undefined) delete process.env[key];
      else process.env[key] = prev[key];
    }
  }
}

test("CRIT-01: guest sessions are strictly isolated per browser guestId (fail-closed)", async () => {
  await withTempDb(async () => {
    const { getDb, schema } = await import("../db/index.ts");
    const { verifyOwnedPlan } = await import("../plan-history.ts");
    const db = await getDb();
    const now = new Date();
    const guestA = generateId("guest");
    const guestB = generateId("guest");
    const planA = generateId("pln");
    const planB = generateId("pln");

    await db.insert(schema.plans).values([
      { id: planA, userId: null, guestId: guestA, title: "Plan Guest A", createdAt: now, updatedAt: now },
      { id: planB, userId: null, guestId: guestB, title: "Plan Guest B", createdAt: now, updatedAt: now }
    ]);

    assert.ok(await verifyOwnedPlan(planA, null, guestA));
    assert.equal(await verifyOwnedPlan(planA, null, guestB), null);
    assert.equal(await verifyOwnedPlan(planA, null, null), null);
    assert.ok(await verifyOwnedPlan(planB, null, guestB));
  });
});

test("CRIT-02: vault encryption fails closed in production when PLANFORGE_SECRET is missing or weak", () => {
  withEnv({ NODE_ENV: "production", PLANFORGE_SECRET: undefined }, () => {
    assert.throws(() => encryptSecret("sk-test-secret"), /PLANFORGE_SECRET/);
  });

  withEnv({ NODE_ENV: "production", PLANFORGE_SECRET: "too-short" }, () => {
    assert.throws(() => encryptSecret("sk-test-secret"), /PLANFORGE_SECRET/);
  });

  withEnv({ NODE_ENV: "production", PLANFORGE_SECRET: "planforge-local-dev-secret-change-in-production" }, () => {
    assert.throws(() => encryptSecret("sk-test-secret"), /PLANFORGE_SECRET/);
  });

  withEnv({ NODE_ENV: "production", PLANFORGE_SECRET: "a9f8e7d6c5b4a3f2e1d0c9b8a7f6e5d4c3b2a1" }, () => {
    const enc = encryptSecret("sk-prod-key-12345");
    assert.equal(decryptSecret(enc), "sk-prod-key-12345");
  });
});

test("CRIT-03: validateBaseUrl blocks RFC1918 private IPs, metadata, and production loopback SSRF", () => {
  assert.throws(() => validateBaseUrl("https://10.0.0.5/v1", "custom"), /privat/i);
  assert.throws(() => validateBaseUrl("https://172.16.10.2/v1", "custom"), /privat/i);
  assert.throws(() => validateBaseUrl("https://192.168.1.25/v1", "custom"), /privat/i);
  assert.throws(() => validateBaseUrl("http://169.254.169.254/latest", "custom"), /metadata/i);
  assert.throws(() => validateBaseUrl("https://[::ffff:127.0.0.1]/v1", "custom"), /privat|lokal|dinonaktifkan/i);

  withEnv({ NODE_ENV: "production", PLANFORGE_ENABLE_LOCAL_CONNECT: undefined }, () => {
    assert.throws(() => validateBaseUrl("http://127.0.0.1:11434/v1", "ollama"), /dinonaktifkan/i);
    assert.throws(() => validateBaseUrl("http://localhost:8000/v1", "custom"), /dinonaktifkan/i);
    assert.equal(validateBaseUrl("https://openrouter.ai/api/v1", "openrouter"), "https://openrouter.ai/api/v1");
  });

  withEnv({ NODE_ENV: "development", PLANFORGE_ENABLE_LOCAL_CONNECT: undefined }, () => {
    assert.equal(validateBaseUrl("http://127.0.0.1:11434/v1", "ollama"), "http://127.0.0.1:11434/v1");
  });
});

test("CRIT-04: local FS bridge fails closed in production even against spoofed Host: localhost", () => {
  const spoofedReq = new Request("http://127.0.0.1:3100/api/connect/local", {
    headers: { host: "localhost:3100" }
  });

  withEnv(
    { NODE_ENV: "production", PLANFORGE_ENABLE_LOCAL_CONNECT: undefined, PLANFORGE_DISABLE_LOCAL_CONNECT: undefined },
    () => {
      assert.equal(isLocalFsBridgeAllowed(spoofedReq), false);
    }
  );

  withEnv(
    { NODE_ENV: "production", PLANFORGE_ENABLE_LOCAL_CONNECT: "true", PLANFORGE_DISABLE_LOCAL_CONNECT: undefined },
    () => {
      assert.equal(isLocalFsBridgeAllowed(spoofedReq), true);
    }
  );

  withEnv(
    { NODE_ENV: "production", PLANFORGE_ENABLE_LOCAL_CONNECT: "true", PLANFORGE_DISABLE_LOCAL_CONNECT: "true" },
    () => {
      assert.equal(isLocalFsBridgeAllowed(spoofedReq), false);
    }
  );
});

test("WARN-01: persistent DB-backed rate limiter enforces limits across SQLite/LibSQL", async () => {
  await withTempDb(async () => {
    const { checkRateLimitPersistent } = await import("../rate-limit-store.ts");
    const key = `persist-rl-${Date.now()}`;
    const r1 = await checkRateLimitPersistent(key, 2, 60_000);
    const r2 = await checkRateLimitPersistent(key, 2, 60_000);
    const r3 = await checkRateLimitPersistent(key, 2, 60_000);

    assert.equal(r1.allowed, true);
    assert.equal(r1.remaining, 1);
    assert.equal(r2.allowed, true);
    assert.equal(r2.remaining, 0);
    assert.equal(r3.allowed, false);
    assert.ok(r3.retryAfterSec >= 1);

    const burstKey = key + "-burst";
    const burst = await Promise.all(Array.from({ length: 12 }, () => checkRateLimitPersistent(burstKey, 3, 60_000)));
    assert.equal(burst.filter(result => result.allowed).length, 3);
    const { getDbClient } = await import("../db/index.ts");
    const client = await getDbClient();
    const stored = await client.execute({ sql: "SELECT count FROM rate_limits WHERE key = ?", args: [burstKey] });
    assert.equal(stored.rows[0].count, 12);
    await client.execute({ sql: "UPDATE rate_limits SET reset_at = 0 WHERE key = ?", args: [burstKey] });
    assert.deepEqual(await checkRateLimitPersistent(burstKey, 3, 60_000), {
      allowed: true, remaining: 2, retryAfterSec: 0
    });
  });
});

test("SEC-HIGH-02: sanitizeSvgMarkup blocks slash-delimited handlers, nested scripts, iframes, and data:text/html", () => {
  const nasty =
    '<svg/onload=alert(1)><scr<script>ipt>evil()</script><iframe src="https://evil.test"></iframe>' +
    '<a xlink:href="javascript:alert(2)" href="data:text/html,<script>alert(3)</script>"><rect onpointerover="bad()" /></a></svg>';
  const cleaned = sanitizeSvgMarkup(nasty);
  assert.ok(!/onload/i.test(cleaned), cleaned);
  assert.ok(!/onpointerover/i.test(cleaned), cleaned);
  assert.ok(!/<script/i.test(cleaned), cleaned);
  assert.ok(!/<iframe/i.test(cleaned), cleaned);
  assert.ok(!/javascript:/i.test(cleaned), cleaned);
  assert.ok(!/data\s*:\s*text\/html/i.test(cleaned), cleaned);
  assert.ok(cleaned.includes("<rect"), cleaned);
});

test("SEC-MED-01: validateBaseUrl blocks hex IPv4-mapped IPv6 cloud metadata even if private hosts allowed", () => {
  withEnv({ NODE_ENV: "development", PLANFORGE_ALLOW_PRIVATE_AI_HOST: "true" }, () => {
    assert.throws(() => validateBaseUrl("http://[::ffff:a9fe:a9fe]/latest/meta-data/", "custom"), /metadata/i);
  });
  withEnv({ NODE_ENV: "production", PLANFORGE_ENABLE_LOCAL_CONNECT: undefined }, () => {
    assert.throws(() => validateBaseUrl("http://[::ffff:7f00:1]:11434/v1", "ollama"), /privat|dinonaktifkan/i);
  });
});

test("CRIT-01: safeReadJsonFile returns fallback gracefully on partial/corrupt JSON without crashing", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pf-safe-json-"));
  const badFile = path.join(tmpDir, "state.json");
  const goodFile = path.join(tmpDir, "ok.json");
  try {
    fs.writeFileSync(badFile, '{"rev": 4, "tasks": {', "utf8");
    fs.writeFileSync(goodFile, '{"rev": 7}', "utf8");
    assert.deepEqual(safeReadJsonFile(badFile, { rev: 0 }), { rev: 0 });
    assert.deepEqual(safeReadJsonFile(path.join(tmpDir, "missing.json"), { rev: -1 }), { rev: -1 });
    assert.deepEqual(safeReadJsonFile(goodFile, { rev: 0 }), { rev: 7 });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("SEC-MED-02: formatSafeServerError hides internal details in production while preserving dev messages", () => {
  withEnv({ NODE_ENV: "production" }, () => {
    const out = formatSafeServerError(new Error("SQLITE_ERROR: syntax near X"), "Gagal memuat data.");
    assert.equal(out, "Gagal memuat data.");
  });
  withEnv({ NODE_ENV: "development" }, () => {
    const out = formatSafeServerError(new Error("SQLITE_ERROR: syntax near X"), "Gagal memuat data.");
    assert.equal(out, "SQLITE_ERROR: syntax near X");
  });
});
