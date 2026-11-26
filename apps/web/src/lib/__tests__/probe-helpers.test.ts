import assert from "node:assert/strict";
import test from "node:test";
import {
  chunkArray,
  classifyProbeFailure,
  selectAllChatModels,
  selectProbeCandidates,
  sortCatalogByProbe
} from "../ai/probe-helpers.ts";
import type { ModelCatalogItem } from "../ai/providers.ts";

test("probe helpers: selects chat candidates while skipping embeddings/audio/image models", () => {
  const catalog: ModelCatalogItem[] = [
    { id: "nvidia/nv-embedqa-e5-v5", name: "EMBED", contextLength: 512 },
    { id: "openai/whisper-large-v3", name: "WHISPER", contextLength: null },
    { id: "stabilityai/sdxl-turbo", name: "SDXL", contextLength: null },
    { id: "deepseek-ai/deepseek-r1", name: "DEEPSEEK R1", contextLength: 128000 },
    { id: "qwen/qwen3-coder:free", name: "QWEN3 CODER", contextLength: 128000, free: true },
    { id: "meta/llama-3.3-70b-instruct", name: "LLAMA 3.3 70B", contextLength: 128000 }
  ];

  const picked = selectProbeCandidates({
    provider: "nvidia",
    catalog,
    assignedModels: ["meta/llama-3.3-70b-instruct"],
    limit: 10
  });

  assert.equal(picked.includes("nvidia/nv-embedqa-e5-v5"), false);
  assert.equal(picked.includes("openai/whisper-large-v3"), false);
  assert.equal(picked.includes("stabilityai/sdxl-turbo"), false);
  assert.equal(picked[0], "meta/llama-3.3-70b-instruct");
  assert.ok(picked.includes("deepseek-ai/deepseek-r1"));
  assert.ok(picked.includes("qwen/qwen3-coder:free"));
});

test("probe helpers: classifies upstream errors cleanly in Indonesian", () => {
  assert.ok(classifyProbeFailure(401, "Invalid API key").includes("ditolak"));
  assert.ok(classifyProbeFailure(402, "Insufficient credits").includes("saldo"));
  assert.ok(classifyProbeFailure(404, "Model not found").includes("404"));
  assert.ok(classifyProbeFailure(429, "Rate limit exceeded").includes("429"));
  assert.ok(classifyProbeFailure(503, "Bad gateway").includes("503"));
  assert.ok(classifyProbeFailure(undefined, "AbortError", true).includes("Timeout"));
  assert.ok(classifyProbeFailure(400, "No endpoints found for model").includes("tidak tersedia"));
});

test("probe helpers: sorts active models fastest-first at top and failed models at bottom", () => {
  const items: ModelCatalogItem[] = [
    { id: "m-fail", name: "FAIL", contextLength: 128000 },
    { id: "m-unchecked", name: "UNCHECKED", contextLength: 128000 },
    { id: "m-slow-ok", name: "SLOW OK", contextLength: 128000 },
    { id: "m-fast-ok", name: "FAST OK", contextLength: 128000 },
    { id: "m-pending", name: "PENDING", contextLength: 128000 }
  ];

  const sorted = sortCatalogByProbe(items, {
    "m-fail": { state: "err" },
    "m-slow-ok": { state: "ok", latencyMs: 1450 },
    "m-fast-ok": { state: "ok", latencyMs: 320 },
    "m-pending": { state: "pending" }
  });

  assert.deepEqual(
    sorted.map((m) => m.id),
    ["m-fast-ok", "m-slow-ok", "m-pending", "m-unchecked", "m-fail"]
  );
});

test("probe helpers: selectAllChatModels returns all chat models and chunkArray splits cleanly", () => {
  const catalog: ModelCatalogItem[] = [
    ...Array.from({ length: 45 }, (_, i) => ({
      id: `vendor/chat-model-${i + 1}`,
      name: `CHAT MODEL ${i + 1}`,
      contextLength: 128000
    })),
    { id: "vendor/text-embedding-3", name: "EMBED", contextLength: 8192 }
  ];

  const all = selectAllChatModels({ provider: "openrouter", catalog });
  assert.equal(all.length, 45);
  assert.equal(all.includes("vendor/text-embedding-3"), false);

  const chunks = chunkArray(all, 20);
  assert.equal(chunks.length, 3);
  assert.equal(chunks[0].length, 20);
  assert.equal(chunks[1].length, 20);
  assert.equal(chunks[2].length, 5);
});
