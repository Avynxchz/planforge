import assert from "node:assert/strict";
import test from "node:test";
import {
  checkRateLimit,
  isLocalFsBridgeAllowed,
  sanitizeSvgMarkup,
  validateSafeProjectPath
} from "../security.ts";

test("phase7 security: rate limiter blocks after maxRequests and tracks retryAfter", () => {
  const key = `test-rl-${Date.now()}`;
  const r1 = checkRateLimit(key, 3, 60_000);
  const r2 = checkRateLimit(key, 3, 60_000);
  const r3 = checkRateLimit(key, 3, 60_000);
  const r4 = checkRateLimit(key, 3, 60_000);

  assert.equal(r1.allowed, true);
  assert.equal(r2.allowed, true);
  assert.equal(r3.allowed, true);
  assert.equal(r4.allowed, false);
  assert.ok(r4.retryAfterSec >= 1);
});

test("phase7 security: local FS bridge allows localhost and blocks public cloud hosts", () => {
  const prevEnable = process.env.PLANFORGE_ENABLE_LOCAL_CONNECT;
  const prevDisable = process.env.PLANFORGE_DISABLE_LOCAL_CONNECT;
  delete process.env.PLANFORGE_ENABLE_LOCAL_CONNECT;
  delete process.env.PLANFORGE_DISABLE_LOCAL_CONNECT;

  try {
    const localReq = new Request("http://127.0.0.1:3100/api/connect/local", {
      headers: { host: "127.0.0.1:3100" }
    });
    assert.equal(isLocalFsBridgeAllowed(localReq), true);

    const publicReq = new Request("https://planforge.example.com/api/connect/local", {
      headers: { host: "planforge.example.com" }
    });
    assert.equal(isLocalFsBridgeAllowed(publicReq), false);

    const proxiedPublicReq = new Request("http://127.0.0.1:3100/api/connect/local", {
      headers: { host: "localhost:3100", "x-forwarded-for": "203.0.113.45" }
    });
    assert.equal(isLocalFsBridgeAllowed(proxiedPublicReq), false);
  } finally {
    if (prevEnable !== undefined) process.env.PLANFORGE_ENABLE_LOCAL_CONNECT = prevEnable;
    if (prevDisable !== undefined) process.env.PLANFORGE_DISABLE_LOCAL_CONNECT = prevDisable;
  }
});

test("phase7 security: safe project path rejects relative, root, null-byte, and OS system dirs", () => {
  assert.equal(validateSafeProjectPath("relative/folder").ok, false);
  assert.equal(validateSafeProjectPath("C:\\").ok, false);
  assert.equal(validateSafeProjectPath("C:\\Windows\\System32").ok, false);
  assert.equal(validateSafeProjectPath("D:\\PROJECTS\\app\0evil").ok, false);
  assert.equal(validateSafeProjectPath("D:\\PROJECTS\\warung-kasir").ok, true);
});

test("phase7 security: SVG sanitizer strips script tags, inline handlers, and javascript URIs", () => {
  const dirty =
    '<svg onload="alert(1)"><script>evil()</script><a href="javascript:alert(2)"><rect onclick="bad()" /></a></svg>';
  const clean = sanitizeSvgMarkup(dirty);
  assert.equal(clean.includes("<script"), false);
  assert.equal(clean.includes("onload"), false);
  assert.equal(clean.includes("onclick"), false);
  assert.equal(clean.includes("javascript:"), false);
  assert.ok(clean.includes("<svg"));
  assert.ok(clean.includes("<rect"));
});
