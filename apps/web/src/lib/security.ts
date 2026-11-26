import path from "node:path";

interface RateBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, RateBucket>();

export function getClientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim() || "unknown";
  return req.headers.get("x-real-ip")?.trim() || "local";
}

/**
 * Lightweight sliding-window rate limiter with automatic stale bucket pruning.
 */
export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; remaining: number; retryAfterSec: number } {
  const now = Date.now();
  if (buckets.size > 2000) {
    for (const [k, v] of buckets) {
      if (v.resetAt <= now) buckets.delete(k);
    }
  }

  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: Math.max(0, maxRequests - 1), retryAfterSec: 0 };
  }

  if (existing.count >= maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000))
    };
  }

  existing.count += 1;
  return { allowed: true, remaining: Math.max(0, maxRequests - existing.count), retryAfterSec: 0 };
}

/**
 * Local filesystem bridge (/api/connect/local & /api/monitor/status) is enabled for local
 * desktop/dev access, or when explicitly opted in via PLANFORGE_ENABLE_LOCAL_CONNECT=true.
 * In production builds it is fail-closed by default to prevent Host-header spoofing on VPS/cloud.
 */
export function isLocalFsBridgeAllowed(req: Request): boolean {
  if (process.env.PLANFORGE_DISABLE_LOCAL_CONNECT === "true") return false;
  if (process.env.PLANFORGE_ENABLE_LOCAL_CONNECT === "true") return true;
  if (process.env.NODE_ENV === "production") return false;

  const host = (req.headers.get("host") || "").toLowerCase().split(":")[0];
  const isLoopbackHost = host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
  const fwdFor = (req.headers.get("x-forwarded-for") || "").trim();
  if (fwdFor && !/^(127\.0\.0\.1|::1|localhost)/i.test(fwdFor)) {
    return false;
  }
  return isLoopbackHost;
}

const BLOCKED_SYSTEM_PREFIXES = [
  /^c:[\\/]windows([\\/]|$)/i,
  /^c:[\\/]program files/i,
  /^c:[\\/]programdata/i,
  /^\/(etc|usr|bin|sbin|var|proc|sys|boot|dev)(\/|$)/i
];

export function validateSafeProjectPath(raw: string): {
  ok: boolean;
  normalized: string;
  reason?: string;
} {
  const clean = raw.trim().replace(/^["']|["']$/g, "");
  if (clean.includes("\0")) {
    return { ok: false, normalized: "", reason: "Path mengandung karakter tidak valid." };
  }
  const isWinAbs = /^[a-zA-Z]:[\\/]/.test(clean);
  const isPosixAbs = clean.startsWith("/");
  if (!isWinAbs && !isPosixAbs) {
    return {
      ok: false,
      normalized: "",
      reason:
        "Path harus berupa alamat folder absolut (contoh: D:\\PROJECTS\\aplikasi-saya atau /home/user/app)."
    };
  }

  const resolved = path.resolve(clean);
  const parsed = path.parse(resolved);
  if (resolved === parsed.root) {
    return { ok: false, normalized: "", reason: "Tidak boleh menunjuk root drive/sistem secara langsung." };
  }

  for (const blocked of BLOCKED_SYSTEM_PREFIXES) {
    if (blocked.test(resolved)) {
      return {
        ok: false,
        normalized: "",
        reason: "Folder sistem operasi dilindungi dan tidak boleh digunakan sebagai folder proyek."
      };
    }
  }

  return { ok: true, normalized: resolved };
}

/**
 * Defense-in-depth sanitizer for rendered Mermaid SVG strings.
 */
export function sanitizeSvgMarkup(svg: string): string {
  return String(svg || "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript:/gi, "");
}
