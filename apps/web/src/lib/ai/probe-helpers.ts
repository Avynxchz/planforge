import { CURATED_MODELS, type ModelCatalogItem, type ProviderId } from "./providers.ts";

export interface ModelProbeResult {
  model: string;
  ok: boolean;
  status?: number;
  latencyMs: number;
  reason?: string;
}

/**
 * Classifies an upstream failure into a short, readable Indonesian badge reason.
 */
export function classifyProbeFailure(status: number | undefined, rawDetail: string, isTimeout = false): string {
  if (isTimeout) return "Timeout (>15d)";
  if (status === 401 || status === 403) return "Key ditolak / tanpa akses";
  if (status === 402) return "Butuh saldo / kredit";
  if (status === 404) return "Tidak tersedia (404)";
  if (status === 429) return "Sedang padat (429)";
  if (status && status >= 500) return `Server provider error (${status})`;
  const lower = String(rawDetail || "").toLowerCase();
  if (/credit|balance|billing|quota|insufficient|payment/.test(lower)) return "Butuh saldo / kuota habis";
  if (/not found|does not exist|deprecated|unavailable|no endpoints/.test(lower)) return "Model tidak tersedia";
  if (/rate.?limit|too many/.test(lower)) return "Sedang padat (429)";
  if (/access|permission|unauthorized|forbidden/.test(lower)) return "Tidak ada akses";
  if (/context|token|max_tokens/.test(lower)) return "Parameter ditolak";
  const clean = String(rawDetail || "").replace(/\s+/g, " ").trim();
  return clean ? clean.slice(0, 64) : status ? `Gagal (HTTP ${status})` : "Tidak dapat diakses";
}

/**
 * Picks up to `limit` best candidate models to probe first:
 * 1. Curated recommended models for this provider that exist in `catalog` (or all curated if catalog is small)
 * 2. Currently assigned stage models
 * 3. Free / popular chat models from `catalog` (skipping obvious embeddings/rerank/audio/image-only models)
 */
const NON_CHAT_MODEL_RE =
  /(embed|rerank|whisper|tts|audio|speech|dall-e|imagen|flux|stable-diffusion|sdxl|moderation|guard|clip|bge-|e5-|nvclip|deplot|kosmos|paddleocr|riva|parakeet)/i;

export function selectProbeCandidates(params: {
  provider: ProviderId;
  catalog: ModelCatalogItem[];
  assignedModels?: string[];
  limit?: number;
}): string[] {
  const { provider, catalog, assignedModels = [], limit = 16 } = params;
  const maxCount = Math.max(1, Math.min(limit, 30));
  const picked: string[] = [];
  const seen = new Set<string>();

  const pushIfValid = (id: string) => {
    const clean = String(id || "").trim();
    if (!clean || seen.has(clean) || picked.length >= maxCount) return;
    if (NON_CHAT_MODEL_RE.test(clean)) return;
    seen.add(clean);
    picked.push(clean);
  };

  const catalogIds = new Set(catalog.map((m) => m.id));

  // 1. Currently assigned models that exist in catalog (or when catalog is empty)
  for (const m of assignedModels) {
    if (!catalog.length || catalogIds.has(m)) pushIfValid(m);
  }

  // 2. Curated recommended models present in the live catalog
  const curated = CURATED_MODELS[provider] || [];
  for (const c of curated) {
    if (!catalog.length || catalogIds.has(c.id)) pushIfValid(c.id);
  }

  // 3. Free models in catalog (super popular on OpenRouter)
  for (const m of catalog) {
    if (m.free) pushIfValid(m.id);
  }

  // 4. High-signal chat/code/reasoning models in catalog
  const preferredRe = /(deepseek|qwen|llama-3\.[123]|claude|gemini-2|gpt-4|gpt-5|nemotron|mistral-large|kimi|glm)/i;
  for (const m of catalog) {
    if (preferredRe.test(m.id)) pushIfValid(m.id);
  }

  // 5. Fill remaining slots with whatever chat models remain
  for (const m of catalog) {
    pushIfValid(m.id);
  }

  return picked;
}

/**
 * Returns ALL eligible chat models in the catalog ordered by priority (assigned -> curated -> free -> popular -> rest),
 * filtering out non-chat models (embeddings, audio, rerank, image-only).
 */
export function selectAllChatModels(params: {
  provider: ProviderId;
  catalog: ModelCatalogItem[];
  assignedModels?: string[];
}): string[] {
  const { provider, catalog, assignedModels = [] } = params;
  const picked: string[] = [];
  const seen = new Set<string>();

  const pushIfValid = (id: string) => {
    const clean = String(id || "").trim();
    if (!clean || seen.has(clean) || NON_CHAT_MODEL_RE.test(clean)) return;
    seen.add(clean);
    picked.push(clean);
  };

  const catalogIds = new Set(catalog.map((m) => m.id));
  for (const m of assignedModels) {
    if (!catalog.length || catalogIds.has(m)) pushIfValid(m);
  }
  for (const c of CURATED_MODELS[provider] || []) {
    if (!catalog.length || catalogIds.has(c.id)) pushIfValid(c.id);
  }
  for (const m of catalog) {
    if (m.free) pushIfValid(m.id);
  }
  const preferredRe = /(deepseek|qwen|llama-3\.[123]|claude|gemini-2|gpt-4|gpt-5|nemotron|mistral-large|kimi|glm)/i;
  for (const m of catalog) {
    if (preferredRe.test(m.id)) pushIfValid(m.id);
  }
  for (const m of catalog) {
    pushIfValid(m.id);
  }
  return picked;
}

export function chunkArray<T>(items: T[], size: number): T[][] {
  const step = Math.max(1, Math.floor(size));
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += step) {
    out.push(items.slice(i, i + step));
  }
  return out;
}

/**
 * Sorts catalog items so verified ACTIVE models (fastest latency first) float to the top,
 * while FAILED models sink cleanly to the bottom.
 */
export function sortCatalogByProbe(
  items: ModelCatalogItem[],
  probes: Record<string, { state: "pending" | "ok" | "err"; latencyMs?: number }>
): ModelCatalogItem[] {
  const rank = (id: string): number => {
    const p = probes[id];
    if (!p) return 2;
    if (p.state === "ok") return 0;
    if (p.state === "pending") return 1;
    return 3;
  };

  return [...items].sort((a, b) => {
    const ra = rank(a.id);
    const rb = rank(b.id);
    if (ra !== rb) return ra - rb;
    if (ra === 0) {
      return (probes[a.id]?.latencyMs ?? 999999) - (probes[b.id]?.latencyMs ?? 999999);
    }
    return 0;
  });
}
