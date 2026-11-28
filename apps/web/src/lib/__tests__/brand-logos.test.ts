import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  BRAND_LOGOS,
  getVendorMonogram,
  resolveModelLogo,
  resolveProviderLogo
} from "../ai/brand-logos.ts";

test("brand-logos: every WebP icon referenced in BRAND_LOGOS exists on disk", () => {
  const publicDir = path.resolve(process.cwd(), "public");
  for (const [key, entry] of Object.entries(BRAND_LOGOS)) {
    for (const rel of [entry.light, entry.dark]) {
      const fullPath = path.join(publicDir, rel.replace(/^\/+/, ""));
      assert.equal(
        fs.existsSync(fullPath),
        true,
        `Missing verified icon for ${key}: ${fullPath}`
      );
      assert.ok(fs.statSync(fullPath).size > 100, `Icon file unexpectedly empty: ${fullPath}`);
    }
  }
});

test("brand-logos: MiniMax models on NVIDIA NIM and OpenRouter resolve to MiniMax (never Grok/xAI)", () => {
  const nimMini = resolveModelLogo(
    { id: "minimaxai/minimax-m3.1-flash", ownedBy: "minimaxai" },
    "nvidia",
    true
  );
  assert.equal(nimMini?.brand, "MiniMax");
  assert.equal(nimMini?.src, "/images/providers/minimax.webp");

  const orMini = resolveModelLogo(
    { id: "minimax/minimax-m3.1-flash", ownedBy: "minimax" },
    "openrouter",
    false
  );
  assert.equal(orMini?.brand, "MiniMax");
  assert.equal(orMini?.src, "/images/providers/minimax.webp");

  const bareMini = resolveModelLogo("minimax-m2.5", "openrouter", true);
  assert.equal(bareMini?.brand, "MiniMax");
});

test("brand-logos: Z.ai / GLM models resolve to modern Z.ai light/dark icons", () => {
  const glmDay = resolveModelLogo(
    { id: "z-ai/glm-5.3-flash", ownedBy: "z-ai" },
    "nvidia",
    true
  );
  assert.equal(glmDay?.brand, "Z.ai (GLM)");
  assert.equal(glmDay?.src, "/images/providers/zai-light.webp");

  const glmNight = resolveModelLogo(
    { id: "z-ai/glm-5.3-flashx-legal", ownedBy: "z-ai" },
    "openrouter",
    false
  );
  assert.equal(glmNight?.src, "/images/providers/zai-dark.webp");
});

test("brand-logos: xAI Grok, NVIDIA NIM vendors, and OpenRouter tilde-prefixed models match accurately", () => {
  assert.equal(
    resolveModelLogo({ id: "x-ai/grok-3", ownedBy: "x-ai" }, "openrouter", true)?.src,
    "/images/providers/xai-light.webp"
  );
  assert.equal(
    resolveModelLogo({ id: "stepfun-ai/step-3.5-flash", ownedBy: "stepfun-ai" }, "nvidia", true)?.src,
    "/images/providers/stepfun.webp"
  );
  assert.equal(
    resolveModelLogo({ id: "snowflake/arctic", ownedBy: "snowflake" }, "nvidia", true)?.src,
    "/images/providers/snowflake.webp"
  );
  assert.equal(
    resolveModelLogo({ id: "moonshotai/kimi-k2.5", ownedBy: "moonshotai" }, "nvidia", false)?.src,
    "/images/providers/kimi-dark.webp"
  );
  assert.equal(
    resolveModelLogo({ id: "~openai/gpt-5", ownedBy: "openai" }, "openrouter", true)?.src,
    "/images/providers/openai-light.webp"
  );
  assert.equal(
    resolveModelLogo({ id: "google/gemma-3-27b-it", ownedBy: "google" }, "nvidia", true)?.src,
    "/images/providers/gemma.webp"
  );
  assert.equal(
    resolveModelLogo({ id: "google/gemini-2.5-pro", ownedBy: "google" }, "openrouter", true)?.src,
    "/images/providers/gemini.webp"
  );
});

test("brand-logos: unknown aggregator vendors return null + monogram instead of wrong brand logo", () => {
  const unknownNim = resolveModelLogo(
    { id: "poolside/malibu-72b", ownedBy: "poolside" },
    "nvidia",
    true
  );
  assert.equal(unknownNim, null);
  assert.deepEqual(getVendorMonogram("poolside/malibu-72b", "poolside"), {
    code: "PO",
    label: "poolside"
  });

  const unknownOr = resolveModelLogo(
    { id: "aion-labs/aion-1.0", ownedBy: "aion-labs" },
    "openrouter",
    true
  );
  assert.equal(unknownOr, null);
  assert.deepEqual(getVendorMonogram("aion-labs/aion-1.0", "aion-labs"), {
    code: "AL",
    label: "aion-labs"
  });

  // Single-brand direct providers still resolve cleanly
  assert.equal(
    resolveModelLogo("custom-internal-model", "anthropic", true)?.src,
    resolveProviderLogo("anthropic", true)?.src
  );
});
