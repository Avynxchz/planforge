import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual
} from "node:crypto";

const DEFAULT_DEV_SECRET = "planforge-local-dev-secret-change-in-production";

function masterKeyBytes(): Buffer {
  const envSecret = (process.env.PLANFORGE_SECRET || "").trim();
  if (process.env.NODE_ENV === "production") {
    if (!envSecret || envSecret.length < 24 || envSecret === DEFAULT_DEV_SECRET) {
      throw new Error(
        "[PlanForge Security] PLANFORGE_SECRET wajib disetel (minimal 24 karakter acak) di environment produksi untuk enkripsi vault API key."
      );
    }
    return createHash("sha256").update(envSecret, "utf8").digest();
  }
  const secret = envSecret || DEFAULT_DEV_SECRET;
  return createHash("sha256").update(secret, "utf8").digest();
}

export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", masterKeyBytes(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString("base64"), tag.toString("base64"), encrypted.toString("base64")].join(".");
}

export function decryptSecret(payload: string): string {
  const parts = String(payload || "").split(".");
  if (parts.length !== 3) throw new Error("Invalid encrypted secret format");
  const iv = Buffer.from(parts[0], "base64");
  const tag = Buffer.from(parts[1], "base64");
  const data = Buffer.from(parts[2], "base64");
  const decipher = createDecipheriv("aes-256-gcm", masterKeyBytes(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

export function maskApiKey(key: string): string {
  const trimmed = String(key || "").trim();
  if (trimmed.length <= 8) return trimmed ? "****" : "";
  return trimmed.slice(0, 4) + "..." + trimmed.slice(-4);
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = String(stored || "").split(":");
  if (!salt || !expectedHex) return false;
  const derived = scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function generateId(prefix = "pf"): string {
  return `${prefix}_${Date.now().toString(36)}_${randomBytes(6).toString("hex")}`;
}
