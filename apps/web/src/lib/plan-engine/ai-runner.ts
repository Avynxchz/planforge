import {
  buildUpstreamHeaders,
  diagnoseUpstreamError,
  formatNetworkError,
  isProviderId,
  PROVIDERS,
  safeUpstreamFetch,
  sanitizeApiKey,
  usesMaxCompletionTokens,
  validateBaseUrl,
  type ProviderId
} from "../ai/providers.ts";
import { extractJson, formatValidationError } from "./normalize.ts";
import type { PromptMessage } from "./prompts.ts";

export interface AiExecutionOptions {
  enforceTokenLimit?: boolean;
  recoverInvalidJson?: boolean;
  provider: string;
  baseUrl?: string;
  apiKey?: string;
  model: string;
  reasoningEffort?: "low" | "balance" | "high" | "xhigh" | "max";
  temperature?: number | null;
  maxTokens?: number | null;
  jsonMode?: boolean;
  signal?: AbortSignal;
}

export interface AiJsonResult {
  parsed: unknown;
  rawText: string;
  usage: { prompt_tokens: number; completion_tokens: number };
  latencyMs: number;
}

export interface SseParseResult {
  text: string;
  reasoningLength: number;
  finishReason: string;
  usage: { prompt_tokens: number; completion_tokens: number };
}

const STREAM_IDLE_TIMEOUT_MS = 120_000;
const HARD_CEILING_TIMEOUT_MS = 360_000;

/**
 * Consumes an OpenAI-compatible Server-Sent Events (SSE) stream and collects assistant text,
 * resetting the idle timeout on every incoming chunk (including proxy keep-alive comments such as
 * OpenRouter's `: OPENROUTER PROCESSING`), so long PRD generations never die from proxy idle drops.
 */
export async function consumeOpenAiSseStream(
  body: ReadableStream<Uint8Array>,
  onActivity?: () => void
): Promise<SseParseResult> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const contentParts: string[] = [];
  let reasoningLength = 0;
  let finishReason = "";
  let promptTokens = 0;
  let completionTokens = 0;

  const processLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line || line.startsWith(":")) return; // SSE comment / keep-alive heartbeat
    if (!line.startsWith("data:")) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") return;
    try {
      const parsed = JSON.parse(payload) as {
        error?: { message?: string };
        choices?: Array<{
          delta?: { content?: string | null; reasoning_content?: string | null; reasoning?: string | null };
          message?: { content?: string | null };
          finish_reason?: string | null;
        }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      if (parsed.error?.message) {
        throw new Error(`Upstream stream error: ${parsed.error.message}`);
      }
      if (parsed.usage) {
        if (typeof parsed.usage.prompt_tokens === "number") promptTokens = parsed.usage.prompt_tokens;
        if (typeof parsed.usage.completion_tokens === "number") completionTokens = parsed.usage.completion_tokens;
      }
      const choice = parsed.choices?.[0];
      if (!choice) return;
      if (typeof choice.delta?.content === "string") {
        contentParts.push(choice.delta.content);
      } else if (typeof choice.message?.content === "string") {
        contentParts.push(choice.message.content);
      }
      if (typeof choice.delta?.reasoning_content === "string") {
        reasoningLength += choice.delta.reasoning_content.length;
      } else if (typeof choice.delta?.reasoning === "string") {
        reasoningLength += choice.delta.reasoning.length;
      }
      if (choice.finish_reason) {
        finishReason = choice.finish_reason;
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith("Upstream stream error:")) throw err;
      // Ignore malformed partial SSE frame
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      onActivity?.();
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || "";
      for (const line of lines) {
        processLine(line);
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      for (const line of buffer.split(/\r?\n/)) {
        processLine(line);
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }

  return {
    text: contentParts.join(""),
    reasoningLength,
    finishReason,
    usage: { prompt_tokens: promptTokens, completion_tokens: completionTokens }
  };
}

function createAbortCoordinator(externalSignal?: AbortSignal) {
  const ctrl = new AbortController();
  let reason: "user" | "idle" | "ceiling" | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;

  const abortWith = (why: "user" | "idle" | "ceiling") => {
    if (!reason) reason = why;
    if (!ctrl.signal.aborted) ctrl.abort();
  };

  const resetIdle = () => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => abortWith("idle"), STREAM_IDLE_TIMEOUT_MS);
  };

  const ceilingTimer = setTimeout(() => abortWith("ceiling"), HARD_CEILING_TIMEOUT_MS);
  resetIdle();

  const onExternalAbort = () => abortWith("user");
  if (externalSignal) {
    if (externalSignal.aborted) abortWith("user");
    else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  const cleanup = () => {
    if (idleTimer) clearTimeout(idleTimer);
    clearTimeout(ceilingTimer);
    if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);
  };

  return {
    signal: ctrl.signal,
    resetIdle,
    cleanup,
    getReason: () => reason
  };
}

export class IncompleteJsonError extends Error {
  raw: string;
  constructor(message: string, raw: string) {
    super(message);
    this.raw = raw;
  }
}

export class ProviderQuotaError extends Error {
  status: number;
  retryAfter: string | null;
  constructor(response: Response, message: string) {
    super(message);
    this.status = response.status;
    this.retryAfter = response.headers.get("retry-after");
  }
}

function upstreamError(response: Response, detail: string, provider: ProviderId) {
  const message = diagnoseUpstreamError(response.status, detail.slice(0, 260), provider);
  return [402, 429].includes(response.status) ? new ProviderQuotaError(response, message) : new Error(message);
}

async function callUpstreamOnce(
  messages: PromptMessage[],
  opts: AiExecutionOptions
): Promise<{ text: string; usage: { prompt_tokens: number; completion_tokens: number }; latencyMs: number }> {
  if (!isProviderId(opts.provider)) {
    throw new Error(`Provider tidak dikenal: ${opts.provider}`);
  }
  const provider: ProviderId = opts.provider;
  const profile = PROVIDERS[provider];
  const cleanBase = validateBaseUrl(opts.baseUrl || "", provider);
  const apiKey = sanitizeApiKey(opts.apiKey || "");
  if (profile.needsKey && !apiKey) {
    throw new Error(`API key ${profile.label} belum diisi.`);
  }

  const headers = buildUpstreamHeaders(provider, apiKey);
  const started = Date.now();
  const guard = createAbortCoordinator(opts.signal);

  try {
    if (profile.wireFormat === "anthropic") {
      const systemText = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
      const nonSystem = messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role, content: m.content }));
      const body: Record<string, unknown> = {
        model: opts.model,
        max_tokens: opts.maxTokens || 12288,
        messages: nonSystem
      };
      if (systemText) body.system = systemText;
      if (opts.temperature != null) body.temperature = opts.temperature;

      let res = await safeUpstreamFetch(
        `${cleanBase}/messages`,
        {
          method: "POST",
          headers,
          body: JSON.stringify(body),
          signal: guard.signal,
          cache: "no-store"
        },
        provider
      );
      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        const currentMax = Number(body.max_tokens) || 12288;
        if (res.status === 400 && /max_tokens/i.test(txt) && currentMax > 4096) {
          body.max_tokens = /4096/.test(txt) ? 4096 : currentMax > 8192 ? 8192 : 4096;
          guard.resetIdle();
          res = await safeUpstreamFetch(
            `${cleanBase}/messages`,
            {
              method: "POST",
              headers,
              body: JSON.stringify(body),
              signal: guard.signal,
              cache: "no-store"
            },
            provider
          );
          if (!res.ok) {
            const retryTxt = await res.text().catch(() => "");
            throw upstreamError(res, retryTxt.slice(0, 260), provider);
          }
        } else {
          throw upstreamError(res, txt.slice(0, 260), provider);
        }
      }
      const data = (await res.json()) as {
        content?: Array<{ type?: string; text?: string }>;
        usage?: { input_tokens?: number; output_tokens?: number };
      };
      const text = (data.content || [])
        .filter((b) => b.type === "text" && typeof b.text === "string")
        .map((b) => b.text)
        .join("");
      if (!text) throw new Error("Model Anthropic mengembalikan respons kosong.");
      return {
        text,
        usage: {
          prompt_tokens: data.usage?.input_tokens || 0,
          completion_tokens: data.usage?.output_tokens || 0
        },
        latencyMs: Date.now() - started
      };
    }

    const effort = opts.reasoningEffort && opts.reasoningEffort !== "balance" ? opts.reasoningEffort : "";
    const makeBody = (
      includeEffort: boolean,
      includeJsonMode: boolean,
      useStream: boolean,
      maxTokensOverride?: number | null
    ) => {
      const body: Record<string, unknown> = {
        model: opts.model,
        messages,
        stream: useStream
      };
      if (includeEffort && effort) {
        if (provider === "openrouter") {
          body.reasoning = { effort: effort === "max" ? "high" : effort };
        } else {
          body.reasoning_effort = effort === "max" || effort === "xhigh" ? "high" : effort;
        }
      }
      if (opts.temperature != null) body.temperature = opts.temperature;
      const effectiveMaxTokens = maxTokensOverride === undefined ? opts.maxTokens : maxTokensOverride;
      if (effectiveMaxTokens) {
        if (usesMaxCompletionTokens(provider, opts.model)) {
          body.max_completion_tokens = effectiveMaxTokens;
        } else {
          body.max_tokens = effectiveMaxTokens;
        }
      }
      if (includeJsonMode) body.response_format = { type: "json_object" };
      return body;
    };

    let useEffort = Boolean(effort);
    let useJson = Boolean(opts.jsonMode);
    let useStream = true;
    let maxTokensOverride: number | null | undefined = undefined;

    let res = await safeUpstreamFetch(
      `${cleanBase}/chat/completions`,
      {
        method: "POST",
        headers,
        body: JSON.stringify(makeBody(useEffort, useJson, useStream, maxTokensOverride)),
        signal: guard.signal,
        cache: "no-store"
      },
      provider
    );

    if (!res.ok && (res.status === 400 || res.status === 422) && (useEffort || useJson || useStream || Boolean(opts.maxTokens))) {
      const errTxt = await res.text().catch(() => "");
      const badEffort = useEffort && /reasoning|effort|unknown|unrecognized|extra_forbidden/i.test(errTxt);
      const badJson = useJson && /response_format|json_object/i.test(errTxt);
      const badStream = useStream && /stream/i.test(errTxt);
      const badMaxTokens =
        Boolean(opts.maxTokens) && /max_tokens|max_completion_tokens|maximum.*token/i.test(errTxt);
      if (badEffort || badJson || badStream || (badMaxTokens && !opts.recoverInvalidJson && !opts.enforceTokenLimit)) {
        if (badEffort) useEffort = false;
        if (badJson) useJson = false;
        if (badStream) useStream = false;
        if (badMaxTokens && !opts.recoverInvalidJson && !opts.enforceTokenLimit) maxTokensOverride = null;
        guard.resetIdle();
        res = await safeUpstreamFetch(
          `${cleanBase}/chat/completions`,
          {
            method: "POST",
            headers,
            body: JSON.stringify(makeBody(useEffort, useJson, useStream, maxTokensOverride)),
            signal: guard.signal,
            cache: "no-store"
          },
          provider
        );
      } else {
        throw upstreamError(res, errTxt.slice(0, 260), provider);
      }
    }

    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      let detail = txt.slice(0, 260);
      try {
        const j = JSON.parse(txt) as { error?: { message?: string } };
        if (j.error?.message) detail = j.error.message.slice(0, 260);
      } catch {
        // keep raw
      }
      throw upstreamError(res, detail, provider);
    }

    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    if (useStream && res.body && contentType.includes("text/event-stream")) {
      const streamed = await consumeOpenAiSseStream(res.body, () => guard.resetIdle());
      if (streamed.finishReason === "length" && !streamed.text.trim()) {
        throw new Error(
          "Batas token habis saat model masih berpikir (reasoning). Gunakan model yang lebih cepat atau kurangi Reasoning Effort."
        );
      }
      if (streamed.finishReason === "length") {
        if (opts.recoverInvalidJson) throw new IncompleteJsonError("Keluaran bagian PRD terpotong.", streamed.text);
        throw new Error(
          "Keluaran model terpotong batas token (finish_reason=length). Pilih model dengan output token lebih besar."
        );
      }
      if (!streamed.text.trim()) {
        if (streamed.reasoningLength > 0) {
          throw new Error(
            "Model hanya mengirim proses berpikir tanpa hasil JSON akhir. Coba ubah Reasoning Effort ke Low/Balance atau ganti model."
          );
        }
        throw new Error("Model mengembalikan respons kosong.");
      }
      return {
        text: streamed.text,
        usage: streamed.usage,
        latencyMs: Date.now() - started
      };
    }

    // Fallback when provider returned standard JSON despite stream=true or after stream fallback
    const data = (await res.json()) as {
      choices?: Array<{
        message?: { content?: string | null; reasoning_content?: string | null };
        finish_reason?: string;
      }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const choice = data.choices?.[0];
    if (choice?.finish_reason === "length") {
      if (opts.recoverInvalidJson) throw new IncompleteJsonError("Keluaran bagian PRD terpotong.", choice.message?.content || "");
      throw new Error(
        "Keluaran model terpotong batas token (finish_reason=length). Pilih model dengan output token lebih besar."
      );
    }
    const text = choice?.message?.content || "";
    if (!text) {
      if (choice?.message?.reasoning_content) {
        throw new Error(
          "Model hanya mengirim reasoning tanpa hasil JSON akhir. Coba ubah Reasoning Effort ke Low/Balance atau ganti model."
        );
      }
      throw new Error("Model mengembalikan respons kosong.");
    }
    return {
      text,
      usage: {
        prompt_tokens: data.usage?.prompt_tokens || 0,
        completion_tokens: data.usage?.completion_tokens || 0
      },
      latencyMs: Date.now() - started
    };
  } catch (err) {
    const abortReason = guard.getReason();
    if (abortReason === "user") {
      const abortErr = new Error("Permintaan dihentikan oleh pengguna.");
      abortErr.name = "AbortError";
      throw abortErr;
    }
    if (abortReason === "idle") {
      throw new Error(
        `Model "${opts.model}" tidak mengirim data baru selama 120 detik (upstream idle/macet). Coba ganti model yang lebih responsif.`
      );
    }
    if (abortReason === "ceiling") {
      throw new Error(
        `Batas waktu total 360 detik tercapai saat menunggu "${opts.model}". Coba pilih model lebih cepat.`
      );
    }
    if (err instanceof IncompleteJsonError || err instanceof ProviderQuotaError) throw err;
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(`Koneksi ke model "${opts.model}" terputus (timeout/dibatalkan).`);
    }
    if (err instanceof Error && (err.message.startsWith("HTTP ") || err.message.startsWith("Upstream stream error:"))) {
      throw err;
    }
    throw new Error(formatNetworkError(err));
  } finally {
    guard.cleanup();
  }
}

export async function runAiJsonStage<T = unknown>(
  messages: PromptMessage[],
  opts: AiExecutionOptions,
  validate?: (parsed: unknown) => T
): Promise<AiJsonResult & { parsed: T }> {
  const first = await callUpstreamOnce(messages, opts);
  try {
    const rawParsed = extractJson(first.text);
    const validated = validate ? validate(rawParsed) : (rawParsed as T);
    return {
      parsed: validated,
      rawText: first.text,
      usage: first.usage,
      latencyMs: first.latencyMs
    };
  } catch (err) {
    if (opts.signal?.aborted || (err instanceof Error && err.name === "AbortError")) {
      throw err;
    }
    const errMsg = formatValidationError(err);
    if (opts.recoverInvalidJson) throw new IncompleteJsonError(errMsg, first.text);
    const retryMessages: PromptMessage[] = [
      ...messages,
      { role: "assistant", content: first.text.slice(0, 12000) },
      {
        role: "user",
        content: `Responsmu sebelumnya gagal divalidasi (${errMsg}). Kembalikan HANYA satu objek JSON utuh yang valid sesuai skema tanpa teks pembuka/penutup.`
      }
    ];
    const second = await callUpstreamOnce(retryMessages, opts);
    try {
      const rawParsed = extractJson(second.text);
      const validated = validate ? validate(rawParsed) : (rawParsed as T);
      return {
        parsed: validated,
        rawText: second.text,
        usage: {
          prompt_tokens: first.usage.prompt_tokens + second.usage.prompt_tokens,
          completion_tokens: first.usage.completion_tokens + second.usage.completion_tokens
        },
        latencyMs: first.latencyMs + second.latencyMs
      };
    } catch (retryErr) {
      throw new Error(formatValidationError(retryErr));
    }
  }
}
