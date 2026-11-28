export interface AiBrandLogo {
  src: string;
  brand: string;
}

export interface ModelLogoInput {
  id: string;
  ownedBy?: string;
  iconUrl?: string;
}

interface BrandLogoEntry {
  brand: string;
  light: string;
  dark: string;
}

/**
 * Registry of visually-verified official AI provider & model vendor WebP icons
 * stored under /public/images/providers/.
 */
export const BRAND_LOGOS: Record<string, BrandLogoEntry> = {
  openrouter: {
    brand: "OpenRouter",
    light: "/images/providers/openrouter-light.webp",
    dark: "/images/providers/openrouter-dark.webp"
  },
  openai: {
    brand: "OpenAI",
    light: "/images/providers/openai-light.webp",
    dark: "/images/providers/openai-dark.webp"
  },
  anthropic: {
    brand: "Anthropic",
    light: "/images/providers/anthropic-light.webp",
    dark: "/images/providers/anthropic-dark.webp"
  },
  claude: {
    brand: "Claude",
    light: "/images/providers/claude.webp",
    dark: "/images/providers/claude.webp"
  },
  gemini: {
    brand: "Google Gemini",
    light: "/images/providers/gemini.webp",
    dark: "/images/providers/gemini.webp"
  },
  gemma: {
    brand: "Google Gemma",
    light: "/images/providers/gemma.webp",
    dark: "/images/providers/gemma.webp"
  },
  groq: {
    brand: "Groq",
    light: "/images/providers/groq.webp",
    dark: "/images/providers/groq.webp"
  },
  deepseek: {
    brand: "DeepSeek",
    light: "/images/providers/deepseek.webp",
    dark: "/images/providers/deepseek.webp"
  },
  nvidia: {
    brand: "NVIDIA NIM",
    light: "/images/providers/nvidia.webp",
    dark: "/images/providers/nvidia.webp"
  },
  together: {
    brand: "Together AI",
    light: "/images/providers/together.webp",
    dark: "/images/providers/together.webp"
  },
  ollama: {
    brand: "Ollama",
    light: "/images/providers/ollama-light.webp",
    dark: "/images/providers/ollama-dark.webp"
  },
  qwen: {
    brand: "Qwen",
    light: "/images/providers/qwen.webp",
    dark: "/images/providers/qwen.webp"
  },
  kimi: {
    brand: "Kimi",
    light: "/images/providers/kimi-light.webp",
    dark: "/images/providers/kimi-dark.webp"
  },
  zai: {
    brand: "Z.ai (GLM)",
    light: "/images/providers/zai-light.webp",
    dark: "/images/providers/zai-dark.webp"
  },
  minimax: {
    brand: "MiniMax",
    light: "/images/providers/minimax.webp",
    dark: "/images/providers/minimax.webp"
  },
  meta: {
    brand: "Meta Llama",
    light: "/images/providers/meta.webp",
    dark: "/images/providers/meta.webp"
  },
  mistral: {
    brand: "Mistral",
    light: "/images/providers/mistral.webp",
    dark: "/images/providers/mistral.webp"
  },
  xai: {
    brand: "xAI Grok",
    light: "/images/providers/xai-light.webp",
    dark: "/images/providers/xai-dark.webp"
  },
  stepfun: {
    brand: "StepFun",
    light: "/images/providers/stepfun.webp",
    dark: "/images/providers/stepfun.webp"
  },
  snowflake: {
    brand: "Snowflake",
    light: "/images/providers/snowflake.webp",
    dark: "/images/providers/snowflake.webp"
  },
  cohere: {
    brand: "Cohere",
    light: "/images/providers/cohere.webp",
    dark: "/images/providers/cohere.webp"
  },
  perplexity: {
    brand: "Perplexity",
    light: "/images/providers/perplexity.webp",
    dark: "/images/providers/perplexity.webp"
  },
  microsoft: {
    brand: "Microsoft",
    light: "/images/providers/microsoft.webp",
    dark: "/images/providers/microsoft.webp"
  },
  amazon: {
    brand: "Amazon Nova",
    light: "/images/providers/amazon.webp",
    dark: "/images/providers/amazon.webp"
  },
  bytedance: {
    brand: "ByteDance",
    light: "/images/providers/bytedance.webp",
    dark: "/images/providers/bytedance.webp"
  },
  baidu: {
    brand: "Baidu",
    light: "/images/providers/baidu.webp",
    dark: "/images/providers/baidu.webp"
  },
  tencent: {
    brand: "Tencent",
    light: "/images/providers/tencent.webp",
    dark: "/images/providers/tencent.webp"
  },
  ibm: {
    brand: "IBM Granite",
    light: "/images/providers/ibm-light.webp",
    dark: "/images/providers/ibm-dark.webp"
  },
  upstage: {
    brand: "Upstage",
    light: "/images/providers/upstage.webp",
    dark: "/images/providers/upstage.webp"
  },
  xiaomi: {
    brand: "Xiaomi MiMo",
    light: "/images/providers/xiaomi-light.webp",
    dark: "/images/providers/xiaomi-dark.webp"
  },
  liquid: {
    brand: "Liquid AI",
    light: "/images/providers/liquid-light.webp",
    dark: "/images/providers/liquid-dark.webp"
  },
  ai21: {
    brand: "AI21 Labs",
    light: "/images/providers/ai21-light.webp",
    dark: "/images/providers/ai21-dark.webp"
  },
  nousresearch: {
    brand: "Nous Research",
    light: "/images/providers/nousresearch-light.webp",
    dark: "/images/providers/nousresearch-dark.webp"
  },
  arcee: {
    brand: "Arcee AI",
    light: "/images/providers/arcee.webp",
    dark: "/images/providers/arcee.webp"
  },
  baichuan: {
    brand: "Baichuan",
    light: "/images/providers/baichuan.webp",
    dark: "/images/providers/baichuan.webp"
  },
  yi: {
    brand: "01.AI (Yi)",
    light: "/images/providers/yi-light.webp",
    dark: "/images/providers/yi-dark.webp"
  },
  internlm: {
    brand: "InternLM",
    light: "/images/providers/internlm.webp",
    dark: "/images/providers/internlm.webp"
  },
  huggingface: {
    brand: "HuggingFace",
    light: "/images/providers/huggingface.webp",
    dark: "/images/providers/huggingface.webp"
  }
};

/**
 * Exact lookup map from authoritative provider API `owned_by` / model vendor slug
 * (OpenRouter, NVIDIA NIM, Together, Groq, etc.) to verified brand keys.
 * Uses exact matching so slugs like "minimaxai" can NEVER collide with "xai".
 */
const VENDOR_SLUG_MAP: Record<string, string> = {
  openrouter: "openrouter",
  openai: "openai",
  chatgpt: "openai",
  anthropic: "claude",
  claude: "claude",
  google: "gemini",
  gemini: "gemini",
  gemma: "gemma",
  groq: "groq",
  deepseek: "deepseek",
  "deepseek-ai": "deepseek",
  nvidia: "nvidia",
  together: "together",
  togethercomputer: "together",
  ollama: "ollama",
  qwen: "qwen",
  alibaba: "qwen",
  moonshot: "kimi",
  moonshotai: "kimi",
  kimi: "kimi",
  "z-ai": "zai",
  zai: "zai",
  zhipu: "zai",
  zhipuai: "zai",
  chatglm: "zai",
  glm: "zai",
  thudm: "zai",
  minimax: "minimax",
  minimaxai: "minimax",
  meta: "meta",
  "meta-llama": "meta",
  mistral: "mistral",
  mistralai: "mistral",
  "x-ai": "xai",
  xai: "xai",
  grok: "xai",
  stepfun: "stepfun",
  "stepfun-ai": "stepfun",
  snowflake: "snowflake",
  cohere: "cohere",
  cohereforai: "cohere",
  perplexity: "perplexity",
  microsoft: "microsoft",
  amazon: "amazon",
  aws: "amazon",
  bytedance: "bytedance",
  "bytedance-seed": "bytedance",
  doubao: "bytedance",
  baidu: "baidu",
  tencent: "tencent",
  ibm: "ibm",
  "ibm-granite": "ibm",
  upstage: "upstage",
  xiaomi: "xiaomi",
  liquid: "liquid",
  ai21: "ai21",
  ai21labs: "ai21",
  nousresearch: "nousresearch",
  arcee: "arcee",
  "arcee-ai": "arcee",
  baichuan: "baichuan",
  "baichuan-inc": "baichuan",
  "01-ai": "yi",
  zeroone: "yi",
  yi: "yi",
  internlm: "internlm",
  "shanghai-ai-lab": "internlm",
  huggingface: "huggingface",
  huggingfaceh4: "huggingface",
  bigcode: "huggingface"
};

/**
 * Single-brand direct providers where every returned model belongs to that provider.
 * Multi-vendor aggregators (openrouter, nvidia, groq, together, custom) are excluded
 * so unknown niche vendors never inherit a misleading provider logo.
 */
const SINGLE_BRAND_PROVIDERS = new Set(["openai", "anthropic", "gemini", "deepseek", "ollama"]);

function pickEntry(key: string, isDay: boolean): AiBrandLogo | null {
  const entry = BRAND_LOGOS[key];
  if (!entry) return null;
  return { src: isDay ? entry.light : entry.dark, brand: entry.brand };
}

function normalizeVendorSlug(raw?: string): string {
  return String(raw || "")
    .toLowerCase()
    .trim()
    .replace(/^~+/, "");
}

function extractVendorAndModelName(modelId: string): { prefix: string; bareName: string } {
  const clean = String(modelId || "").toLowerCase().trim();
  const slashIdx = clean.indexOf("/");
  if (slashIdx > 0) {
    return {
      prefix: normalizeVendorSlug(clean.slice(0, slashIdx)),
      bareName: clean.slice(slashIdx + 1)
    };
  }
  return { prefix: "", bareName: clean };
}

function resolveByVendorSlug(slug: string, bareName: string, isDay: boolean): AiBrandLogo | null {
  if (!slug) return null;
  const mapped = VENDOR_SLUG_MAP[slug];
  if (!mapped) return null;
  if (mapped === "gemini" && /(?:^|[\s:_-])gemma(?:$|[\s:_-]|\d)/.test(bareName)) {
    return pickEntry("gemma", isDay);
  }
  return pickEntry(mapped, isDay);
}

/**
 * Resolves an official local WebP logo for a BYOK or WebChat provider ID.
 */
export function resolveProviderLogo(providerId: string, isDay: boolean): AiBrandLogo | null {
  const id = normalizeVendorSlug(providerId);
  if (id === "anthropic") return pickEntry("anthropic", isDay);
  if (id === "chatgpt") return pickEntry("openai", isDay);
  const mapped = VENDOR_SLUG_MAP[id] || id;
  return pickEntry(mapped, isDay);
}

/**
 * Resolves an accurate logo for a model catalog entry using:
 * 1) Authoritative API metadata (`ownedBy` from NVIDIA NIM / OpenRouter / OpenAI-compatible APIs)
 *    and exact vendor prefix before `/` (zero substring collisions).
 * 2) Direct provider-supplied safe `https://` `iconUrl` if available.
 * 3) Strict boundary-anchored model family detection on the bare model name.
 * 4) Direct-provider fallback ONLY for single-brand providers (never slaps an aggregator logo
 *    onto an unknown third-party vendor).
 */
export function resolveModelLogo(
  model: string | ModelLogoInput,
  fallbackProviderId: string,
  isDay: boolean
): AiBrandLogo | null {
  const input: ModelLogoInput = typeof model === "string" ? { id: model } : model;
  const { prefix, bareName } = extractVendorAndModelName(input.id);
  const ownedSlug = normalizeVendorSlug(input.ownedBy);

  // 1. Authoritative vendor slug from API owned_by or exact ID prefix
  const byOwned = resolveByVendorSlug(ownedSlug, bareName, isDay);
  if (byOwned) return byOwned;

  const byPrefix = resolveByVendorSlug(prefix, bareName, isDay);
  if (byPrefix) return byPrefix;

  // 2. Explicit safe HTTPS icon URL returned directly by the upstream provider API
  if (input.iconUrl && /^https:\/\/[^\s"'<>]+$/i.test(input.iconUrl)) {
    return { src: input.iconUrl, brand: input.ownedBy || prefix || "AI Model" };
  }

  // 3. Strict boundary-anchored family detection on the bare model name
  if (/(?:^|[\s:_-])minimax(?:$|[\s:_-]|\d)/.test(bareName)) return pickEntry("minimax", isDay);
  if (/(?:^|[\s:_-])(?:glm|chatglm)(?:$|[\s:._-]|\d)/.test(bareName)) return pickEntry("zai", isDay);
  if (/(?:^|[\s:_-])claude(?:$|[\s:_-]|\d)/.test(bareName)) return pickEntry("claude", isDay);
  if (/(?:^|[\s:_-])gemma(?:$|[\s:_-]|\d)/.test(bareName)) return pickEntry("gemma", isDay);
  if (/(?:^|[\s:_-])gemini(?:$|[\s:_-]|\d)/.test(bareName)) return pickEntry("gemini", isDay);
  if (/(?:^|[\s:_-])deepseek(?:$|[\s:_-]|\d)/.test(bareName)) return pickEntry("deepseek", isDay);
  if (/(?:^|[\s:_-])(?:qwen|qwq)(?:$|[\s:_-]|\d)/.test(bareName)) return pickEntry("qwen", isDay);
  if (/(?:^|[\s:_-])(?:kimi|moonshot)(?:$|[\s:_-]|\d)/.test(bareName)) return pickEntry("kimi", isDay);
  if (/(?:^|[\s:_-])grok(?:$|[\s:_-]|\d)/.test(bareName)) return pickEntry("xai", isDay);
  if (/(?:^|[\s:_-])(?:gpt|chatgpt|o1|o3|o4)(?:$|[\s:._-]|\d)/.test(bareName)) return pickEntry("openai", isDay);
  if (/(?:^|[\s:_-])nemotron(?:$|[\s:_-]|\d)/.test(bareName)) return pickEntry("nvidia", isDay);
  if (/(?:^|[\s:_-])llama(?:$|[\s:._-]|\d)/.test(bareName)) return pickEntry("meta", isDay);
  if (/(?:^|[\s:_-])(?:mistral|mixtral|codestral|devstral|pixtral|ministral)(?:$|[\s:_-]|\d)/.test(bareName)) {
    return pickEntry("mistral", isDay);
  }
  if (/(?:^|[\s:_-])step(?:$|[\s:._-]|\d)/.test(bareName)) return pickEntry("stepfun", isDay);
  if (/(?:^|[\s:_-])arctic(?:$|[\s:_-]|\d)/.test(bareName)) return pickEntry("snowflake", isDay);
  if (/(?:^|[\s:_-])command(?:$|[\s:_-])/.test(bareName)) return pickEntry("cohere", isDay);
  if (/(?:^|[\s:_-])sonar(?:$|[\s:_-])/.test(bareName)) return pickEntry("perplexity", isDay);
  if (/(?:^|[\s:_-])phi-(?:\d|mini|medium|small)/.test(bareName)) return pickEntry("microsoft", isDay);
  if (/(?:^|[\s:_-])nova(?:$|[\s:_-])/.test(bareName)) return pickEntry("amazon", isDay);
  if (/(?:^|[\s:_-])granite(?:$|[\s:._-]|\d)/.test(bareName)) return pickEntry("ibm", isDay);
  if (/(?:^|[\s:_-])solar(?:$|[\s:_-])/.test(bareName)) return pickEntry("upstage", isDay);
  if (/(?:^|[\s:_-])jamba(?:$|[\s:_-])/.test(bareName)) return pickEntry("ai21", isDay);
  if (/(?:^|[\s:_-])starcoder(?:$|[\s:._-]|\d)/.test(bareName)) return pickEntry("huggingface", isDay);
  if (/(?:^|[\s:_-])hunyuan(?:$|[\s:_-])/.test(bareName)) return pickEntry("tencent", isDay);
  if (/(?:^|[\s:_-])ernie(?:$|[\s:_-])/.test(bareName)) return pickEntry("baidu", isDay);
  if (/(?:^|[\s:_-])doubao(?:$|[\s:_-])/.test(bareName)) return pickEntry("bytedance", isDay);
  if (/(?:^|[\s:_-])baichuan(?:$|[\s:_-]|\d)/.test(bareName)) return pickEntry("baichuan", isDay);
  if (/(?:^|[\s:_-])internlm(?:$|[\s:_-]|\d)/.test(bareName)) return pickEntry("internlm", isDay);

  // 4. Only fall back to provider logo for direct single-brand providers
  const prov = normalizeVendorSlug(fallbackProviderId);
  if (SINGLE_BRAND_PROVIDERS.has(prov)) {
    return resolveProviderLogo(prov, isDay);
  }
  return null;
}

/**
 * Generates a clean 2-character vendor monogram (e.g. "PS" for "poolside", "AL" for "aion-labs")
 * for niche third-party vendors returned by multi-model APIs that have no local icon.
 */
export function getVendorMonogram(modelId: string, ownedBy?: string): { code: string; label: string } {
  const { prefix, bareName } = extractVendorAndModelName(modelId);
  const raw = normalizeVendorSlug(ownedBy) || prefix || bareName || "AI";
  const parts = raw.split(/[-_\s.]+/).filter(Boolean);
  const code =
    parts.length >= 2
      ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
      : raw.slice(0, 2).toUpperCase();
  return { code: code || "AI", label: ownedBy || prefix || "Model" };
}

export function formatContextLabel(contextLength?: number | null): string {
  if (!contextLength || contextLength <= 0) return "";
  if (contextLength >= 1_000_000) {
    const m = contextLength / 1_000_000;
    return `${Number.isInteger(m) ? m : m.toFixed(1)}M context`;
  }
  return `${Math.round(contextLength / 1000)}K context`;
}
