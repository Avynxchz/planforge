import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { eq } from "drizzle-orm";
import {
  decryptSecret,
  encryptSecret,
  generateId,
  hashPassword,
  maskApiKey,
  verifyPassword
} from "../crypto.ts";
import {
  buildUpstreamHeaders,
  detectProviderFromKey,
  diagnoseUpstreamError,
  formatModelName,
  PROVIDERS,
  sanitizeApiKey,
  usesMaxCompletionTokens,
  validateBaseUrl
} from "../ai/providers.ts";

test("crypto: AES-256-GCM encrypts, decrypts, and rejects tampering", () => {
  const secret = "nvapi-test-key-1234567890abcdef";
  const encrypted = encryptSecret(secret);
  assert.notEqual(encrypted, secret);
  assert.equal(encrypted.split(".").length, 3);
  assert.equal(decryptSecret(encrypted), secret);
  assert.equal(maskApiKey(secret), "nvap...cdef");

  const tampered = encrypted.slice(0, -2) + (encrypted.endsWith("AA") ? "BB" : "AA");
  assert.throws(() => decryptSecret(tampered));
});

test("crypto: scrypt password hash verifies valid password and rejects wrong password", () => {
  const hashed = hashPassword("SuperSecret!2026");
  assert.equal(verifyPassword("SuperSecret!2026", hashed), true);
  assert.equal(verifyPassword("WrongPassword", hashed), false);
});

test("providers: SSRF validation blocks cloud metadata and insecure public http", () => {
  assert.equal(validateBaseUrl("", "nvidia"), "https://integrate.api.nvidia.com/v1");
  assert.equal(validateBaseUrl("http://127.0.0.1:11434/v1/", "ollama"), "http://127.0.0.1:11434/v1");
  assert.throws(() => validateBaseUrl("http://169.254.169.254/latest/meta-data", "custom"), /metadata/i);
  assert.throws(() => validateBaseUrl("http://127.0.0.1:8080/v1", "nvidia"), /lokal/i);
  assert.throws(() => validateBaseUrl("http://api.example.com/v1", "custom"), /HTTPS/i);
  assert.equal(formatModelName("nvidia/llama-3.3-nemotron-super-49b-v1"), "LLAMA 3.3 NEMOTRON SUPER 49B V1");
  assert.equal(buildUpstreamHeaders("nvidia", "nvapi-123").Authorization, "Bearer nvapi-123");
  assert.equal(buildUpstreamHeaders("anthropic", "sk-ant-1")["x-api-key"], "sk-ant-1");
  assert.ok(Object.keys(PROVIDERS).length >= 11);

  // API key sanitization, provider auto-detection, max_completion_tokens & baseUrl demo fallback
  assert.equal(sanitizeApiKey('  "Bearer nvapi-abc\r\n"  '), "nvapi-abc");
  assert.equal(detectProviderFromKey("nvapi-xyz123"), "nvidia");
  assert.equal(detectProviderFromKey("sk-or-v1-abc"), "openrouter");
  assert.equal(detectProviderFromKey("AIzaSyTestKey"), "gemini");
  assert.equal(detectProviderFromKey("sk-ant-api03-x"), "anthropic");
  assert.equal(detectProviderFromKey("gsk_12345"), "groq");
  assert.equal(usesMaxCompletionTokens("openai", "gpt-5"), true);
  assert.equal(usesMaxCompletionTokens("openai", "o4-mini"), true);
  assert.equal(usesMaxCompletionTokens("openai", "gpt-4.1"), false);
  assert.equal(validateBaseUrl("demo", "nvidia"), "https://integrate.api.nvidia.com/v1");
  assert.ok(diagnoseUpstreamError(401, "Invalid key", "nvidia").includes("ditolak"));
  assert.ok(diagnoseUpstreamError(404, "Not found", "openrouter").includes("tidak ditemukan"));
});

test("db: Drizzle + LibSQL auto-initializes tables and persists plan sessions cleanly", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pf-v2-db-"));
  const dbFile = path.join(tmpDir, "test.db");
  const prevUrl = process.env.PLANFORGE_DB_URL;
  process.env.PLANFORGE_DB_URL = `file:${dbFile.replace(/\\/g, "/")}`;
  delete (globalThis as Record<string, unknown>).__planforgeDb;

  try {
    const { getDb, getDbClient, schema } = await import("../db/index.ts");
    const db = await getDb();
    const now = new Date();
    const userId = generateId("usr");
    const planId = generateId("pln");

    await db.insert(schema.users).values({
      id: userId,
      email: "founder@planforge.local",
      name: "Founder",
      passwordHash: hashPassword("pass1234"),
      createdAt: now,
      updatedAt: now
    });

    await db.insert(schema.plans).values({
      id: planId,
      userId,
      title: "IUL FnB",
      idea: "Sistem QR Menu & Kasir FnB",
      domainPack: "pos-fnb",
      createdAt: now,
      updatedAt: now
    });

    const rows = await db.select().from(schema.plans).where(eq(schema.plans.id, planId));
    assert.equal(rows.length, 1);
    assert.equal(rows[0].title, "IUL FnB");
    assert.equal(rows[0].domainPack, "pos-fnb");

    const client = await getDbClient();
    client.close();
    delete (globalThis as Record<string, unknown>).__planforgeDb;
  } finally {
    if (prevUrl === undefined) delete process.env.PLANFORGE_DB_URL;
    else process.env.PLANFORGE_DB_URL = prevUrl;
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 80 });
    } catch {
      // Windows may retain SQLite lock briefly until process exit
    }
  }
});
