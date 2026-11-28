export interface AiBrandLogo {
  src: string;
  brand: string;
}

interface BrandLogoEntry {
  brand: string;
  light: string;
  dark: string;
}

const BRAND_LOGOS: Record<string, BrandLogoEntry> = {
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
    brand: "Gemini",
    light: "/images/providers/gemini.webp",
    dark: "/images/providers/gemini.webp"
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
  glm: {
    brand: "GLM (Z.ai)",
    light: "/images/providers/glm.webp",
    dark: "/images/providers/glm.webp"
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
  }
};

function pickEntry(key: string, isDay: boolean): AiBrandLogo | null {
  const entry = BRAND_LOGOS[key];
  if (!entry) return null;
  return { src: isDay ? entry.light : entry.dark, brand: entry.brand };
}

/**
 * Resolves an official local WebP logo for a BYOK or WebChat provider ID.
 */
export function resolveProviderLogo(providerId: string, isDay: boolean): AiBrandLogo | null {
  const id = String(providerId || "").toLowerCase().trim();
  if (id === "chatgpt") return pickEntry("openai", isDay);
  if (id === "zhipu" || id === "zai" || id === "chatglm") return pickEntry("glm", isDay);
  if (id === "moonshot") return pickEntry("kimi", isDay);
  return pickEntry(id, isDay);
}

/**
 * Resolves an official local WebP logo from a model ID (e.g. "anthropic/claude-sonnet-4",
 * "google/gemini-2.5-pro", "deepseek/deepseek-chat", "qwen/qwen3-coder"), falling back to provider logo.
 */
export function resolveModelLogo(
  modelId: string,
  fallbackProviderId: string,
  isDay: boolean
): AiBrandLogo | null {
  const m = String(modelId || "").toLowerCase();
  if (/\bclaude\b|anthropic\//.test(m)) return pickEntry("claude", isDay);
  if (/\bgemini\b|\bgemma\b|google\//.test(m)) return pickEntry("gemini", isDay);
  if (/\bdeepseek\b/.test(m)) return pickEntry("deepseek", isDay);
  if (/\bqwen\b|\bqwq\b/.test(m)) return pickEntry("qwen", isDay);
  if (/\bkimi\b|\bmoonshot\b/.test(m)) return pickEntry("kimi", isDay);
  if (/\bglm\b|\bzhipu\b|\bz-ai\b|\bchatglm\b/.test(m)) return pickEntry("glm", isDay);
  if (/\bgpt\b|\bo1\b|\bo3\b|\bo4\b|\bchatgpt\b|openai\//.test(m)) return pickEntry("openai", isDay);
  if (/\bnemotron\b|nvidia\//.test(m)) return pickEntry("nvidia", isDay);
  if (/\bllama\b|meta-llama\//.test(m)) return pickEntry("meta", isDay);
  if (/\bmistral\b|\bmixtral\b|\bcodestral\b|\bdevstral\b|\bpixtral\b/.test(m)) {
    return pickEntry("mistral", isDay);
  }
  if (/\bgrok\b|x-ai\/|xai\//.test(m)) return pickEntry("xai", isDay);
  return resolveProviderLogo(fallbackProviderId, isDay);
}

export function formatContextLabel(contextLength?: number | null): string {
  if (!contextLength || contextLength <= 0) return "";
  if (contextLength >= 1_000_000) {
    const m = contextLength / 1_000_000;
    return `${Number.isInteger(m) ? m : m.toFixed(1)}M context`;
  }
  return `${Math.round(contextLength / 1000)}K context`;
}
