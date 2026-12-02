export type ProviderId =
  | "openrouter"
  | "nvidia"
  | "openai"
  | "gemini"
  | "anthropic"
  | "groq"
  | "deepseek"
  | "together"
  | "ollama"
  | "custom"
  | "demo";

export interface ProviderProfile {
  id: ProviderId;
  label: string;
  baseUrl: string;
  needsKey: boolean;
  listable: boolean;
  placeholder: string;
  wireFormat: "openai" | "anthropic" | "demo";
}

export interface ModelCatalogItem {
  id: string;
  name: string;
  contextLength: number | null;
  ownedBy?: string;
  isCombo?: boolean;
  iconUrl?: string;
  pricing?: {
    prompt?: number;
    completion?: number;
  };
  free?: boolean;
}

export const PROVIDERS: Record<ProviderId, ProviderProfile> = {
  openrouter: {
    id: "openrouter",
    label: "OpenRouter (Multi-Model)",
    baseUrl: "https://openrouter.ai/api/v1",
    needsKey: true,
    listable: true,
    placeholder: "sk-or-...",
    wireFormat: "openai"
  },
  nvidia: {
    id: "nvidia",
    label: "NVIDIA NIM",
    baseUrl: "https://integrate.api.nvidia.com/v1",
    needsKey: true,
    listable: true,
    placeholder: "nvapi-...",
    wireFormat: "openai"
  },
  openai: {
    id: "openai",
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    needsKey: true,
    listable: true,
    placeholder: "sk-...",
    wireFormat: "openai"
  },
  gemini: {
    id: "gemini",
    label: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    needsKey: true,
    listable: true,
    placeholder: "AIza...",
    wireFormat: "openai"
  },
  anthropic: {
    id: "anthropic",
    label: "Anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    needsKey: true,
    listable: true,
    placeholder: "sk-ant-...",
    wireFormat: "anthropic"
  },
  groq: {
    id: "groq",
    label: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    needsKey: true,
    listable: true,
    placeholder: "gsk_...",
    wireFormat: "openai"
  },
  deepseek: {
    id: "deepseek",
    label: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    needsKey: true,
    listable: true,
    placeholder: "sk-...",
    wireFormat: "openai"
  },
  together: {
    id: "together",
    label: "Together AI",
    baseUrl: "https://api.together.xyz/v1",
    needsKey: true,
    listable: true,
    placeholder: "...",
    wireFormat: "openai"
  },
  ollama: {
    id: "ollama",
    label: "Ollama Lokal",
    baseUrl: "http://127.0.0.1:11434/v1",
    needsKey: false,
    listable: true,
    placeholder: "Tidak perlu API key",
    wireFormat: "openai"
  },
  custom: {
    id: "custom",
    label: "Custom OpenAI-Compatible",
    baseUrl: "https://api.openai.com/v1",
    needsKey: true,
    listable: true,
    placeholder: "sk-...",
    wireFormat: "openai"
  },
  demo: {
    id: "demo",
    label: "Demo Offline",
    baseUrl: "demo",
    needsKey: false,
    listable: false,
    placeholder: "Mode demo lokal",
    wireFormat: "demo"
  }
};

export const CURATED_MODELS: Record<string, ModelCatalogItem[]> = {
  nvidia: [
    { id: "nvidia/llama-3.3-nemotron-super-49b-v1", name: "LLAMA 3.3 NEMOTRON SUPER 49B V1", contextLength: 128000 },
    { id: "nvidia/llama-3.1-nemotron-ultra-253b-v1", name: "LLAMA 3.1 NEMOTRON ULTRA 253B V1", contextLength: 128000 },
    { id: "deepseek-ai/deepseek-r1", name: "DEEPSEEK R1", contextLength: 128000 },
    { id: "deepseek-ai/deepseek-v3.2", name: "DEEPSEEK V3.2", contextLength: 128000 },
    { id: "qwen/qwen3-coder-480b-a35b-instruct", name: "QWEN3 CODER 480B A35B INSTRUCT", contextLength: 256000 },
    { id: "qwen/qwq-32b", name: "QWQ 32B", contextLength: 128000 },
    { id: "mistralai/mistral-large-2-instruct", name: "MISTRAL LARGE 2 INSTRUCT", contextLength: 128000 },
    { id: "meta/llama-3.3-70b-instruct", name: "LLAMA 3.3 70B INSTRUCT", contextLength: 128000 }
  ],
  openrouter: [
    { id: "deepseek/deepseek-chat-v3-0324", name: "DEEPSEEK CHAT V3", contextLength: 128000 },
    { id: "anthropic/claude-sonnet-4", name: "CLAUDE SONNET 4", contextLength: 200000 },
    { id: "google/gemini-2.5-flash", name: "GEMINI 2.5 FLASH", contextLength: 1000000 },
    { id: "google/gemini-2.5-pro", name: "GEMINI 2.5 PRO", contextLength: 1000000 },
    { id: "qwen/qwen3-coder", name: "QWEN3 CODER", contextLength: 256000 },
    { id: "moonshotai/kimi-k2", name: "KIMI K2", contextLength: 128000 }
  ],
  openai: [
    { id: "gpt-5", name: "GPT 5", contextLength: 256000 },
    { id: "gpt-4.1", name: "GPT 4.1", contextLength: 1000000 },
    { id: "gpt-4.1-mini", name: "GPT 4.1 MINI", contextLength: 1000000 },
    { id: "o4-mini", name: "O4 MINI", contextLength: 200000 }
  ],
  gemini: [
    { id: "gemini-2.5-pro", name: "GEMINI 2.5 PRO", contextLength: 1000000 },
    { id: "gemini-2.5-flash", name: "GEMINI 2.5 FLASH", contextLength: 1000000 },
    { id: "gemini-2.5-flash-lite", name: "GEMINI 2.5 FLASH LITE", contextLength: 1000000 }
  ],
  anthropic: [
    { id: "claude-sonnet-4-20250514", name: "CLAUDE SONNET 4", contextLength: 200000 },
    { id: "claude-opus-4-20250514", name: "CLAUDE OPUS 4", contextLength: 200000 },
    { id: "claude-3-7-sonnet-20250219", name: "CLAUDE 3.7 SONNET", contextLength: 200000 }
  ],
  groq: [
    { id: "llama-3.3-70b-versatile", name: "LLAMA 3.3 70B VERSATILE", contextLength: 128000 },
    { id: "qwen-qwq-32b", name: "QWQ 32B", contextLength: 128000 }
  ],
  deepseek: [
    { id: "deepseek-chat", name: "DEEPSEEK CHAT", contextLength: 128000 },
    { id: "deepseek-reasoner", name: "DEEPSEEK REASONER", contextLength: 128000 }
  ],
  together: [
    { id: "deepseek-ai/DeepSeek-V3", name: "DEEPSEEK V3", contextLength: 128000 },
    { id: "meta-llama/Llama-3.3-70B-Instruct-Turbo", name: "LLAMA 3.3 70B TURBO", contextLength: 128000 }
  ]
};

export function formatModelName(modelId: string): string {
  const raw = String(modelId || "").trim();
  if (!raw) return "";
  const noPrefix = raw.includes("/") ? raw.slice(raw.lastIndexOf("/") + 1) : raw;
  const noVariant = noPrefix.replace(/:(?:free|extended|beta|thinking|online)$/i, "");
  const clean = noVariant
    .replace(/-(?:20\d{2}-\d{2}-\d{2}|20\d{6}|\d{4})$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return (clean || noVariant).toUpperCase();
}

export function isProviderId(value: string): value is ProviderId {
  return Object.prototype.hasOwnProperty.call(PROVIDERS, value);
}

/**
 * Cleans accidental quotes, whitespace, newlines, or duplicated "Bearer " prefix from pasted API keys.
 */
export function sanitizeApiKey(raw: string): string {
  return String(raw || "")
    .replace(/[\r\n\t]+/g, "")
    .trim()
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/^Bearer\s+/i, "")
    .trim();
}

/**
 * Detects an unambiguous provider from well-known API key prefixes to prevent provider/key mismatches.
 */
export function detectProviderFromKey(rawKey: string): ProviderId | null {
  const key = sanitizeApiKey(rawKey);
  if (!key) return null;
  if (key.startsWith("nvapi-")) return "nvidia";
  if (key.startsWith("sk-or-")) return "openrouter";
  if (key.startsWith("sk-ant-")) return "anthropic";
  if (key.startsWith("gsk_")) return "groq";
  if (key.startsWith("AIza")) return "gemini";
  return null;
}

export function usesMaxCompletionTokens(provider: ProviderId, model: string): boolean {
  if (provider !== "openai") return false;
  return /^(gpt-5|o1|o3|o4)/i.test(String(model || "").trim());
}

export function formatNetworkError(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const cause = (err as Error & { cause?: { code?: string; message?: string } }).cause;
  const code = cause?.code ? `[${cause.code}] ` : "";
  const causeMsg = cause?.message && cause.message !== err.message ? ` — ${cause.message}` : "";
  return `${code}${err.message}${causeMsg}`.trim();
}

export function diagnoseUpstreamError(status: number, detail: string, provider: ProviderId): string {
  const label = PROVIDERS[provider]?.label || provider;
  const snippet = detail ? ` (${detail.slice(0, 220)})` : "";
  if (status === 401 || status === 403) {
    return `HTTP ${status}: API key ${label} ditolak. Cek apakah key valid, belum expired, dan sesuai dengan provider yang dipilih.${snippet}`;
  }
  if (status === 402) {
    return `HTTP 402: Saldo / kredit akun ${label} tidak mencukupi.${snippet}`;
  }
  if (status === 404) {
    return `HTTP 404: Model atau endpoint tidak ditemukan di ${label}. Klik "Test Key & Muat Model" lalu pilih model dari katalog aktif.${snippet}`;
  }
  if (status === 429) {
    return `HTTP 429: Terkena batas rate-limit ${label}. Tunggu beberapa detik atau pilih model lain.${snippet}`;
  }
  return `HTTP ${status}: ${detail || `Permintaan ke ${label} gagal.`}`;
}

function stripBrackets(host: string): string {
  return host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
}

function parseIpv4Octets(host: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return null;
  const nums = m.slice(1).map((n) => Number(n));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return nums;
}

function isIpv4PrivateOrReserved(octets: number[]): "loopback" | "metadata" | "private" | null {
  const [a, b] = octets;
  if (a === 169 && b === 254) return "metadata";
  if (a === 127 || a === 0) return "loopback";
  if (a === 10) return "private";
  if (a === 172 && b >= 16 && b <= 31) return "private";
  if (a === 192 && b === 168) return "private";
  if (a === 100 && b >= 64 && b <= 127) return "private";
  return null;
}

function classifyHostSafety(rawHost: string): "public" | "loopback" | "metadata" | "private" {
  const host = stripBrackets(rawHost.toLowerCase().trim());
  if (!host) return "private";
  if (
    host === "169.254.169.254" ||
    host === "metadata.google.internal" ||
    host === "metadata.goog" ||
    host === "instance-data" ||
    host.endsWith(".internal")
  ) {
    return "metadata";
  }
  if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "0.0.0.0" || host === "::") {
    return "loopback";
  }
  const v4 = parseIpv4Octets(host);
  if (v4) {
    return isIpv4PrivateOrReserved(v4) || "public";
  }
  // IPv4-mapped IPv6 addresses in dotted (::ffff:127.0.0.1) or hex (::ffff:7f00:1 / ::ffff:a9fe:a9fe) form.
  // Never treat IPv4-mapped IPv6 as legitimate local Ollama/Custom loopback: classify metadata as "metadata"
  // and any other non-public mapped address as "private" so SSRF bypass attempts always fail closed.
  if (host.startsWith("::ffff:")) {
    const tail = host.slice(7);
    let octets = parseIpv4Octets(tail);
    if (!octets) {
      const hexMatch = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(tail);
      if (hexMatch) {
        const hi = parseInt(hexMatch[1], 16);
        const lo = parseInt(hexMatch[2], 16);
        octets = [(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff];
      }
    }
    if (octets) {
      const mappedKind = isIpv4PrivateOrReserved(octets);
      if (mappedKind === "metadata") return "metadata";
      if (mappedKind) return "private";
      return "public";
    }
    return "private";
  }
  // IPv6 ULA (fc00::/7) and link-local (fe80::/10)
  if (/^(fc|fd)[0-9a-f]{2}:/i.test(host) || /^fe[89ab][0-9a-f]:/i.test(host)) {
    return "private";
  }
  if (host.endsWith(".local") || host.endsWith(".localhost")) {
    return "loopback";
  }
  return "public";
}

/**
 * Validates upstream base URL against SSRF to cloud metadata, loopback, and RFC1918 private networks.
 * Localhost/127.0.0.1 is only permitted for Ollama/Custom outside public production deployments.
 */
export function validateBaseUrl(rawUrl: string, provider: ProviderId): string {
  if (provider === "demo") return "demo";
  const trimmed = String(rawUrl || "").trim().replace(/\/+$/, "");
  if (provider === "custom" && !trimmed) throw new Error("Isi Base URL gateway OpenAI-compatible.");
  const fallback = PROVIDERS[provider].baseUrl;
  const candidate = trimmed && trimmed !== "demo" ? trimmed : fallback;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error("Base URL tidak valid.");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Base URL wajib menggunakan protokol http atau https.");
  }
  const safety = classifyHostSafety(parsed.hostname);
  const allowLocalMode =
    process.env.NODE_ENV !== "production" || process.env.PLANFORGE_ENABLE_LOCAL_CONNECT === "true";

  if (safety === "metadata") {
    throw new Error("Alamat metadata internal diblokir demi keamanan.");
  }
  if (safety === "private") {
    if (!allowLocalMode || process.env.PLANFORGE_ALLOW_PRIVATE_AI_HOST !== "true") {
      throw new Error("Alamat jaringan privat diblokir demi keamanan (anti-SSRF).");
    }
  }
  if (safety === "loopback") {
    if (!allowLocalMode) {
      throw new Error("Endpoint lokal/loopback dinonaktifkan pada server produksi publik.");
    }
    if (provider !== "ollama" && provider !== "custom") {
      throw new Error("Endpoint lokal hanya diizinkan untuk Ollama Lokal atau Custom.");
    }
  }
  if (parsed.protocol === "http:" && safety !== "loopback") {
    throw new Error("Endpoint publik wajib menggunakan HTTPS.");
  }
  return candidate;
}

export function buildUpstreamHeaders(provider: ProviderId, apiKey: string): Record<string, string> {
  const cleanKey = sanitizeApiKey(apiKey);
  const headers: Record<string, string> = {
    "Content-Type": "application/json"
  };
  if (provider === "anthropic") {
    if (cleanKey) headers["x-api-key"] = cleanKey;
    headers["anthropic-version"] = "2023-06-01";
    return headers;
  }
  if (cleanKey) headers["Authorization"] = `Bearer ${cleanKey}`;
  if (provider === "openrouter") {
    headers["HTTP-Referer"] = process.env.PLANFORGE_APP_URL || "http://localhost:3100";
    headers["X-Title"] = "PlanForge v2";
  }
  return headers;
}

/**
 * SSRF-hardened upstream fetch: disables blind redirects and re-validates any redirect target
 * through validateBaseUrl before following (max 3 hops).
 */
export async function safeUpstreamFetch(
  url: string,
  init: RequestInit,
  provider: ProviderId,
  maxRedirects = 3
): Promise<Response> {
  let currentUrl = url;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const res = await fetch(currentUrl, { ...init, redirect: "manual" });
    if (res.status < 300 || res.status >= 400) return res;
    const location = res.headers.get("location");
    if (!location) return res;
    const resolved = new URL(location, currentUrl).toString();
    validateBaseUrl(resolved, provider);
    currentUrl = resolved;
  }
  throw new Error("Terlalu banyak pengalihan (redirect) dari server provider AI.");
}
