import {
  buildUpstreamHeaders,
  diagnoseUpstreamError,
  formatNetworkError,
  isLocalLoopbackUrl,
  isProviderId,
  parseAffordableTokens,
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
  usage: { prompt_tokens: number; completion_tokens: number; reasoning_tokens?: number };
  latencyMs: number;
  responseModel?: string;
  finishReason?: string;
  reasoningEffortSent?: string | null;
  maxTokensSent?: number | null;
}

export interface SseParseResult {
  text: string;
  reasoningLength: number;
  finishReason: string;
  responseModel: string;
  usage: { prompt_tokens: number; completion_tokens: number; reasoning_tokens?: number };
}

export type IncompleteFailureKind =
  | "output_limit"
  | "empty_output_limit"
  | "empty_response"
  | "invalid_json"
  | "wrong_section";

export interface IncompleteJsonMeta {
  failureKind?: IncompleteFailureKind;
  finishReason?: string;
  requestedMaxTokens?: number | null;
  completionTokens?: number;
  reasoningLength?: number;
  reasoningTokens?: number;
  requestedModel?: string;
  responseModel?: string;
  reasoningEffortSent?: string | null;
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
  let responseModel = "";
  let promptTokens = 0;
  let completionTokens = 0;
  let reasoningTokens = 0;

  const processLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line || line.startsWith(":")) return; // SSE comment / keep-alive heartbeat
    if (!line.startsWith("data:")) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") return;
    try {
      const parsed = JSON.parse(payload) as {
        model?: string;
        error?: { message?: string };
        choices?: Array<{
          delta?: {
            content?: string | null;
            reasoning_content?: string | null;
            reasoning?: string | null;
            reasoning_details?: Array<{ text?: string }>;
          };
          message?: {
            content?: string | null;
            reasoning_content?: string | null;
            reasoning?: string | null;
          };
          finish_reason?: string | null;
        }>;
        usage?: {
          prompt_tokens?: number;
          completion_tokens?: number;
          reasoning_tokens?: number;
          completion_tokens_details?: { reasoning_tokens?: number };
        };
      };
      if (parsed.error?.message) {
        throw new Error(`Upstream stream error: ${parsed.error.message}`);
      }
      if (typeof parsed.model === "string" && parsed.model.trim()) {
        responseModel = parsed.model.trim();
      }
      if (parsed.usage) {
        if (typeof parsed.usage.prompt_tokens === "number") promptTokens = parsed.usage.prompt_tokens;
        if (typeof parsed.usage.completion_tokens === "number") completionTokens = parsed.usage.completion_tokens;
        const rt =
          parsed.usage.completion_tokens_details?.reasoning_tokens ?? parsed.usage.reasoning_tokens;
        if (typeof rt === "number" && rt > 0) reasoningTokens = rt;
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
      } else if (Array.isArray(choice.delta?.reasoning_details)) {
        for (const item of choice.delta.reasoning_details) {
          if (typeof item?.text === "string") reasoningLength += item.text.length;
        }
      } else if (typeof choice.message?.reasoning_content === "string") {
        reasoningLength += choice.message.reasoning_content.length;
      } else if (typeof choice.message?.reasoning === "string") {
        reasoningLength += choice.message.reasoning.length;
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
    responseModel,
    usage: {
      prompt_tokens: promptTokens,
      completion_tokens: completionTokens,
      ...(reasoningTokens > 0 ? { reasoning_tokens: reasoningTokens } : {})
    }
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
  failureKind: IncompleteFailureKind;
  finishReason?: string;
  requestedMaxTokens?: number | null;
  completionTokens?: number;
  reasoningLength?: number;
  reasoningTokens?: number;
  requestedModel?: string;
  responseModel?: string;
  reasoningEffortSent?: string | null;

  constructor(message: string, raw: string, meta?: IncompleteJsonMeta) {
    super(message);
    this.raw = raw;
    this.failureKind = meta?.failureKind || "invalid_json";
    this.finishReason = meta?.finishReason;
    this.requestedMaxTokens = meta?.requestedMaxTokens;
    this.completionTokens = meta?.completionTokens;
    this.reasoningLength = meta?.reasoningLength;
    this.reasoningTokens = meta?.reasoningTokens;
    this.requestedModel = meta?.requestedModel;
    this.responseModel = meta?.responseModel;
    this.reasoningEffortSent = meta?.reasoningEffortSent;
  }
}

function outputLimitError(
  opts: AiExecutionOptions,
  text: string,
  meta: {
    reasoningLength: number;
    reasoningTokens: number;
    completionTokens: number;
    responseModel?: string;
    requestedMaxTokens?: number | null;
    reasoningEffortSent?: string | null;
  }
): Error {
  const maxTok = meta.requestedMaxTokens ?? opts.maxTokens;
  const limit = maxTok ? ` (permintaan: ${maxTok} token)` : "";
  const modelNote =
    meta.responseModel && meta.responseModel !== opts.model
      ? ` [model: ${meta.responseModel}]`
      : "";
  const hasReasoning = meta.reasoningLength > 0 || meta.reasoningTokens > 0;
  let message: string;
  let failureKind: IncompleteFailureKind;
  if (text.trim()) {
    failureKind = "output_limit";
    message = `Jawaban model terpotong karena batas panjang jawaban${limit}${modelNote}.`;
  } else if (hasReasoning) {
    failureKind = "empty_output_limit";
    const reasoningInfo = meta.reasoningTokens > 0
      ? `${meta.reasoningTokens} token berpikir`
      : `${meta.reasoningLength} karakter berpikir`;
    const effortNote = meta.reasoningEffortSent
      ? ` (terkirim reasoning_effort=${meta.reasoningEffortSent}; provider mungkin mengabaikannya)`
      : "";
    message = `Model mencapai batas panjang jawaban${limit}${modelNote} sebelum mengirim hasil karena kuota habis untuk reasoning (${reasoningInfo})${effortNote}.`;
  } else {
    failureKind = "empty_output_limit";
    message = `Model mencapai batas panjang jawaban${limit}${modelNote} sebelum mengirim hasil (finish_reason=length tanpa teks maupun reasoning yang terbaca).`;
  }
  const errMeta: IncompleteJsonMeta = {
    failureKind,
    finishReason: "length",
    requestedMaxTokens: maxTok ?? null,
    completionTokens: meta.completionTokens,
    reasoningLength: meta.reasoningLength,
    reasoningTokens: meta.reasoningTokens,
    requestedModel: opts.model,
    responseModel: meta.responseModel || opts.model,
    reasoningEffortSent: meta.reasoningEffortSent ?? null
  };
  return opts.recoverInvalidJson ? new IncompleteJsonError(message, text, errMeta) : new Error(message);
}

function emptyOutputError(
  opts: AiExecutionOptions,
  meta: {
    finishReason: string;
    reasoningLength: number;
    reasoningTokens: number;
    completionTokens: number;
    responseModel?: string;
    requestedMaxTokens?: number | null;
    reasoningEffortSent?: string | null;
  }
): Error {
  const modelNote =
    meta.responseModel && meta.responseModel !== opts.model
      ? ` [model: ${meta.responseModel}]`
      : "";
  const hasReasoning = meta.reasoningLength > 0 || meta.reasoningTokens > 0;
  const message = hasReasoning
    ? `Model${modelNote} hanya mengirim proses berpikir tanpa hasil JSON akhir. Coba ubah Reasoning Effort ke Low atau ganti model langsung.`
    : `Model${modelNote} mengembalikan respons kosong.`;
  if (!opts.recoverInvalidJson) return new Error(message);
  return new IncompleteJsonError(message, "", {
    failureKind: "empty_response",
    finishReason: meta.finishReason || "stop",
    requestedMaxTokens: meta.requestedMaxTokens ?? opts.maxTokens ?? null,
    completionTokens: meta.completionTokens,
    reasoningLength: meta.reasoningLength,
    reasoningTokens: meta.reasoningTokens,
    requestedModel: opts.model,
    responseModel: meta.responseModel || opts.model,
    reasoningEffortSent: meta.reasoningEffortSent ?? null
  });
}

export class ProviderQuotaError extends Error {
  status: number;
  retryAfter: string | null;
  detail: string;
  affordableTokens: number | null;
  requestedModel?: string;
  responseModel?: string;
  requestedMaxTokens?: number | null;

  constructor(
    response: Response,
    message: string,
    meta?: { detail?: string; requestedModel?: string; responseModel?: string; requestedMaxTokens?: number | null }
  ) {
    super(message);
    this.status = response.status;
    this.retryAfter = response.headers.get("retry-after");
    this.detail = meta?.detail || "";
    this.affordableTokens = parseAffordableTokens(this.detail || message);
    this.requestedModel = meta?.requestedModel;
    this.responseModel = meta?.responseModel;
    this.requestedMaxTokens = meta?.requestedMaxTokens;
  }
}

export class UpstreamHttpError extends Error {
  status: number;
  provider: ProviderId;
  detail: string;
  requestedModel?: string;
  responseModel?: string;
  requestedMaxTokens?: number | null;

  constructor(
    response: Response,
    provider: ProviderId,
    message: string,
    meta?: { detail?: string; requestedModel?: string; responseModel?: string; requestedMaxTokens?: number | null }
  ) {
    super(message);
    this.status = response.status;
    this.provider = provider;
    this.detail = meta?.detail || "";
    this.requestedModel = meta?.requestedModel;
    this.responseModel = meta?.responseModel;
    this.requestedMaxTokens = meta?.requestedMaxTokens;
  }
}

function readHeaderModel(res: Response): string {
  return (
    res.headers.get("x-9router-model") ||
    res.headers.get("x-model") ||
    res.headers.get("x-served-model") ||
    ""
  ).trim();
}

function extractUpstreamErrorInfo(rawBody: string): {
  detail: string;
  code: string;
  failedGeneration: string;
} {
  let detail = rawBody.slice(0, 320);
  let code = "";
  let failedGeneration = "";
  try {
    const parsed = JSON.parse(rawBody) as {
      error?: { message?: string; code?: string; failed_generation?: string } | string;
      message?: string;
      detail?: string;
    };
    if (typeof parsed.error === "string") {
      detail = parsed.error.slice(0, 320);
    } else if (parsed.error && typeof parsed.error === "object") {
      if (typeof parsed.error.message === "string" && parsed.error.message.trim()) {
        detail = parsed.error.message.slice(0, 320);
      }
      if (typeof parsed.error.code === "string") code = parsed.error.code;
      if (typeof parsed.error.failed_generation === "string") {
        failedGeneration = parsed.error.failed_generation;
      }
    } else if (typeof parsed.message === "string" && parsed.message.trim()) {
      detail = parsed.message.slice(0, 320);
    } else if (typeof parsed.detail === "string" && parsed.detail.trim()) {
      detail = parsed.detail.slice(0, 320);
    }
  } catch {
    // keep raw snippet
  }
  return { detail, code, failedGeneration };
}

function upstreamError(
  response: Response,
  detail: string,
  provider: ProviderId,
  meta?: { requestedModel?: string; requestedMaxTokens?: number | null }
) {
  const message = diagnoseUpstreamError(response.status, detail.slice(0, 260), provider);
  const responseModel = readHeaderModel(response) || undefined;
  if (response.status === 402 || response.status === 429 || response.status === 413) {
    return new ProviderQuotaError(response, message, {
      detail,
      requestedModel: meta?.requestedModel,
      responseModel,
      requestedMaxTokens: meta?.requestedMaxTokens
    });
  }
  return new UpstreamHttpError(response, provider, message, {
    detail,
    requestedModel: meta?.requestedModel,
    responseModel,
    requestedMaxTokens: meta?.requestedMaxTokens
  });
}

async function callUpstreamOnce(
  messages: PromptMessage[],
  opts: AiExecutionOptions
): Promise<{
  text: string;
  usage: { prompt_tokens: number; completion_tokens: number; reasoning_tokens?: number };
  latencyMs: number;
  responseModel?: string;
  finishReason?: string;
  reasoningEffortSent?: string | null;
  maxTokensSent?: number | null;
}> {
  if (!isProviderId(opts.provider)) {
    throw new Error(`Provider tidak dikenal: ${opts.provider}`);
  }
  const provider: ProviderId = opts.provider;
  const profile = PROVIDERS[provider];
  const cleanBase = validateBaseUrl(opts.baseUrl || "", provider);
  const apiKey = sanitizeApiKey(opts.apiKey || "");
  const isLocalCustom = provider === "custom" && isLocalLoopbackUrl(cleanBase);
  if (profile.needsKey && !isLocalCustom && !apiKey) {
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
        const info = extractUpstreamErrorInfo(txt);
        const currentMax = Number(body.max_tokens) || 12288;
        if (res.status === 400 && /max_tokens/i.test(txt) && currentMax > 4096 && !opts.enforceTokenLimit) {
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
            const retryInfo = extractUpstreamErrorInfo(retryTxt);
            throw upstreamError(res, retryInfo.detail, provider, {
              requestedModel: opts.model,
              requestedMaxTokens: Number(body.max_tokens)
            });
          }
        } else {
          throw upstreamError(res, info.detail, provider, {
            requestedModel: opts.model,
            requestedMaxTokens: currentMax
          });
        }
      }
      const data = (await res.json()) as {
        model?: string;
        stop_reason?: string;
        content?: Array<{ type?: string; text?: string }>;
        usage?: { input_tokens?: number; output_tokens?: number };
      };
      const text = (data.content || [])
        .filter((b) => b.type === "text" && typeof b.text === "string")
        .map((b) => b.text)
        .join("");
      const actualMax = Number(body.max_tokens) || null;
      const responseModel = data.model?.trim() || readHeaderModel(res) || opts.model;
      if (data.stop_reason === "max_tokens") {
        throw outputLimitError(opts, text, {
          reasoningLength: 0,
          reasoningTokens: 0,
          completionTokens: data.usage?.output_tokens || 0,
          responseModel,
          requestedMaxTokens: actualMax,
          reasoningEffortSent: null
        });
      }
      if (!text) {
        throw emptyOutputError(opts, {
          finishReason: data.stop_reason || "stop",
          reasoningLength: 0,
          reasoningTokens: 0,
          completionTokens: data.usage?.output_tokens || 0,
          responseModel,
          requestedMaxTokens: actualMax,
          reasoningEffortSent: null
        });
      }
      return {
        text,
        usage: {
          prompt_tokens: data.usage?.input_tokens || 0,
          completion_tokens: data.usage?.output_tokens || 0
        },
        latencyMs: Date.now() - started,
        responseModel,
        finishReason: data.stop_reason || "end_turn",
        reasoningEffortSent: null,
        maxTokensSent: actualMax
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
    let lastFailedGeneration = "";

    const effectiveRequestedMax = () =>
      maxTokensOverride === undefined ? opts.maxTokens ?? null : maxTokensOverride;
    const effectiveEffortSent = () =>
      useEffort && effort
        ? provider === "openrouter"
          ? effort === "max"
            ? "high"
            : effort
          : effort === "max" || effort === "xhigh"
            ? "high"
            : effort
        : null;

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
      const info = extractUpstreamErrorInfo(errTxt);
      if (info.failedGeneration) lastFailedGeneration = info.failedGeneration;
      const badEffort = useEffort && /reasoning|effort|unknown|unrecognized|extra_forbidden/i.test(errTxt);
      const isJsonValidateFailed =
        info.code === "json_validate_failed" ||
        /json_validate_failed|failed_generation|Failed to generate JSON/i.test(errTxt);
      const badJson = useJson && (isJsonValidateFailed || /response_format|json_object/i.test(errTxt));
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
      } else if (isJsonValidateFailed && opts.recoverInvalidJson) {
        throw new IncompleteJsonError(
          `Model gagal membentuk JSON valid (${info.detail}).`,
          info.failedGeneration,
          {
            failureKind: "invalid_json",
            requestedMaxTokens: effectiveRequestedMax(),
            requestedModel: opts.model,
            responseModel: readHeaderModel(res) || opts.model,
            reasoningEffortSent: effectiveEffortSent()
          }
        );
      } else {
        throw upstreamError(res, info.detail, provider, {
          requestedModel: opts.model,
          requestedMaxTokens: effectiveRequestedMax()
        });
      }
    }

    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      const info = extractUpstreamErrorInfo(txt);
      const failedRaw = info.failedGeneration || lastFailedGeneration;
      if (
        (res.status === 400 || res.status === 422) &&
        opts.recoverInvalidJson &&
        (info.code === "json_validate_failed" || Boolean(failedRaw))
      ) {
        throw new IncompleteJsonError(
          `Model gagal membentuk JSON valid (${info.detail}).`,
          failedRaw,
          {
            failureKind: "invalid_json",
            requestedMaxTokens: effectiveRequestedMax(),
            requestedModel: opts.model,
            responseModel: readHeaderModel(res) || opts.model,
            reasoningEffortSent: effectiveEffortSent()
          }
        );
      }
      throw upstreamError(res, info.detail, provider, {
        requestedModel: opts.model,
        requestedMaxTokens: effectiveRequestedMax()
      });
    }

    const headerModel = readHeaderModel(res);
    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    if (useStream && res.body && contentType.includes("text/event-stream")) {
      const streamed = await consumeOpenAiSseStream(res.body, () => guard.resetIdle());
      const responseModel = streamed.responseModel || headerModel || opts.model;
      const reasoningTokens = streamed.usage.reasoning_tokens || 0;
      if (streamed.finishReason === "length") {
        throw outputLimitError(opts, streamed.text, {
          reasoningLength: streamed.reasoningLength,
          reasoningTokens,
          completionTokens: streamed.usage.completion_tokens,
          responseModel,
          requestedMaxTokens: effectiveRequestedMax(),
          reasoningEffortSent: effectiveEffortSent()
        });
      }
      if (!streamed.text.trim()) {
        throw emptyOutputError(opts, {
          finishReason: streamed.finishReason || "stop",
          reasoningLength: streamed.reasoningLength,
          reasoningTokens,
          completionTokens: streamed.usage.completion_tokens,
          responseModel,
          requestedMaxTokens: effectiveRequestedMax(),
          reasoningEffortSent: effectiveEffortSent()
        });
      }
      return {
        text: streamed.text,
        usage: streamed.usage,
        latencyMs: Date.now() - started,
        responseModel,
        finishReason: streamed.finishReason || "stop",
        reasoningEffortSent: effectiveEffortSent(),
        maxTokensSent: effectiveRequestedMax()
      };
    }

    // Fallback when provider returned standard JSON despite stream=true or after stream fallback
    const data = (await res.json()) as {
      model?: string;
      choices?: Array<{
        message?: {
          content?: string | null;
          reasoning_content?: string | null;
          reasoning?: string | null;
        };
        finish_reason?: string;
      }>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        reasoning_tokens?: number;
        completion_tokens_details?: { reasoning_tokens?: number };
      };
    };
    const choice = data.choices?.[0];
    const responseModel = (typeof data.model === "string" && data.model.trim()) || headerModel || opts.model;
    const reasoningStr = choice?.message?.reasoning_content || choice?.message?.reasoning || "";
    const reasoningTokens =
      data.usage?.completion_tokens_details?.reasoning_tokens ?? data.usage?.reasoning_tokens ?? 0;
    const completionTokens = data.usage?.completion_tokens || 0;
    if (choice?.finish_reason === "length") {
      throw outputLimitError(opts, choice.message?.content || "", {
        reasoningLength: reasoningStr.length,
        reasoningTokens,
        completionTokens,
        responseModel,
        requestedMaxTokens: effectiveRequestedMax(),
        reasoningEffortSent: effectiveEffortSent()
      });
    }
    const text = choice?.message?.content || "";
    if (!text.trim()) {
      throw emptyOutputError(opts, {
        finishReason: choice?.finish_reason || "stop",
        reasoningLength: reasoningStr.length,
        reasoningTokens,
        completionTokens,
        responseModel,
        requestedMaxTokens: effectiveRequestedMax(),
        reasoningEffortSent: effectiveEffortSent()
      });
    }
    return {
      text,
      usage: {
        prompt_tokens: data.usage?.prompt_tokens || 0,
        completion_tokens: completionTokens,
        ...(reasoningTokens > 0 ? { reasoning_tokens: reasoningTokens } : {})
      },
      latencyMs: Date.now() - started,
      responseModel,
      finishReason: choice?.finish_reason || "stop",
      reasoningEffortSent: effectiveEffortSent(),
      maxTokensSent: effectiveRequestedMax()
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
    if (
      err instanceof IncompleteJsonError ||
      err instanceof ProviderQuotaError ||
      err instanceof UpstreamHttpError
    ) {
      throw err;
    }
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
      latencyMs: first.latencyMs,
      responseModel: first.responseModel,
      finishReason: first.finishReason,
      reasoningEffortSent: first.reasoningEffortSent,
      maxTokensSent: first.maxTokensSent
    };
  } catch (err) {
    if (opts.signal?.aborted || (err instanceof Error && err.name === "AbortError")) {
      throw err;
    }
    const errMsg = formatValidationError(err);
    if (opts.recoverInvalidJson) {
      const failureKind: IncompleteFailureKind = /JSON ini untuk bagian \d+/i.test(errMsg)
        ? "wrong_section"
        : "invalid_json";
      throw new IncompleteJsonError(errMsg, first.text, {
        failureKind,
        finishReason: first.finishReason,
        requestedMaxTokens: first.maxTokensSent ?? opts.maxTokens ?? null,
        completionTokens: first.usage.completion_tokens,
        reasoningTokens: first.usage.reasoning_tokens,
        requestedModel: opts.model,
        responseModel: first.responseModel || opts.model,
        reasoningEffortSent: first.reasoningEffortSent
      });
    }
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
        latencyMs: first.latencyMs + second.latencyMs,
        responseModel: second.responseModel || first.responseModel,
        finishReason: second.finishReason,
        reasoningEffortSent: second.reasoningEffortSent,
        maxTokensSent: second.maxTokensSent
      };
    } catch (retryErr) {
      throw new Error(formatValidationError(retryErr));
    }
  }
}
