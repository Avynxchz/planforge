import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, resolveServerSavedKey } from "@/lib/auth";
import { classifyProbeFailure, type ModelProbeResult } from "@/lib/ai/probe-helpers";
import {
  buildUpstreamHeaders,
  detectProviderFromKey,
  formatNetworkError,
  isProviderId,
  PROVIDERS,
  safeUpstreamFetch,
  sanitizeApiKey,
  usesMaxCompletionTokens,
  validateBaseUrl,
  type ProviderId
} from "@/lib/ai/providers";
import { checkRateLimitPersistent } from "@/lib/rate-limit-store";
import { getClientIp } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 120;

const ProbeRequestSchema = z.object({
  provider: z.string().min(1),
  baseUrl: z.string().optional().default(""),
  apiKey: z.string().optional().default(""),
  models: z.array(z.string().min(1)).min(1).max(30),
  timeoutMs: z.number().int().min(4000).max(30000).optional().default(15000)
});

function parseErrSnippet(text: string): string {
  try {
    const j = JSON.parse(text) as {
      error?: { message?: string } | string;
      message?: string;
      detail?: string;
    };
    if (typeof j.error === "string") return j.error;
    if (j.error?.message) return j.error.message;
    if (j.message) return j.message;
    if (j.detail) return j.detail;
  } catch {
    // keep raw snippet
  }
  return text.slice(0, 180);
}

async function probeSingleModel(params: {
  provider: ProviderId;
  cleanBase: string;
  headers: Record<string, string>;
  model: string;
  timeoutMs: number;
  outerSignal: AbortSignal;
}): Promise<ModelProbeResult> {
  const { provider, cleanBase, headers, model, timeoutMs, outerSignal } = params;
  const profile = PROVIDERS[provider];
  const isAnthropic = profile.wireFormat === "anthropic";
  const url = isAnthropic ? `${cleanBase}/messages` : `${cleanBase}/chat/completions`;
  const started = Date.now();

  const ctrl = new AbortController();
  const onOuterAbort = () => ctrl.abort();
  if (outerSignal.aborted) {
    return { model, ok: false, latencyMs: 0, reason: "Dibatalkan" };
  }
  outerSignal.addEventListener("abort", onOuterAbort, { once: true });
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);

  const buildPayload = (tokenMode: "max_tokens" | "max_completion_tokens" | "none") => {
    if (isAnthropic) {
      return { model, max_tokens: 24, messages: [{ role: "user", content: "OK" }] };
    }
    const body: Record<string, unknown> = {
      model,
      stream: false,
      messages: [{ role: "user", content: "OK" }]
    };
    if (tokenMode === "max_completion_tokens") body.max_completion_tokens = 24;
    else if (tokenMode === "max_tokens") body.max_tokens = 24;
    return body;
  };

  try {
    const initMode = usesMaxCompletionTokens(provider, model) ? "max_completion_tokens" : "max_tokens";
    let res = await safeUpstreamFetch(
      url,
      {
        method: "POST",
        headers,
        body: JSON.stringify(buildPayload(initMode)),
        signal: ctrl.signal,
        cache: "no-store"
      },
      provider
    );

    if (!res.ok && !isAnthropic && (res.status === 400 || res.status === 422)) {
      const errTxt = await res.text().catch(() => "");
      if (/max_completion_tokens|max_tokens/i.test(errTxt)) {
        const retryMode = initMode === "max_tokens" ? "max_completion_tokens" : "none";
        res = await safeUpstreamFetch(
          url,
          {
            method: "POST",
            headers,
            body: JSON.stringify(buildPayload(retryMode)),
            signal: ctrl.signal,
            cache: "no-store"
          },
          provider
        );
      } else {
        return {
          model,
          ok: false,
          status: res.status,
          latencyMs: Math.max(1, Date.now() - started),
          reason: classifyProbeFailure(res.status, parseErrSnippet(errTxt))
        };
      }
    }

    const latencyMs = Math.max(1, Date.now() - started);
    if (!res.ok) {
      const errTxt = await res.text().catch(() => "");
      return {
        model,
        ok: false,
        status: res.status,
        latencyMs,
        reason: classifyProbeFailure(res.status, parseErrSnippet(errTxt))
      };
    }

    return { model, ok: true, status: res.status, latencyMs };
  } catch (err) {
    const latencyMs = Math.max(1, Date.now() - started);
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      model,
      ok: false,
      latencyMs,
      reason: outerSignal.aborted
        ? "Dibatalkan"
        : classifyProbeFailure(undefined, formatNetworkError(err), isAbort)
    };
  } finally {
    clearTimeout(timer);
    outerSignal.removeEventListener("abort", onOuterAbort);
  }
}

export async function POST(req: Request) {
  try {
    const rl = await checkRateLimitPersistent(`ai-probe:${getClientIp(req)}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: `Terlalu banyak pemindaian model. Coba lagi dalam ${rl.retryAfterSec} detik.` },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }
    const raw = await req.json();
    const parsed = ProbeRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Payload scan model tidak valid." }, { status: 400 });
    }

    const { provider, baseUrl, apiKey, models, timeoutMs } = parsed.data;
    if (!isProviderId(provider)) {
      return NextResponse.json({ ok: false, error: `Provider tidak dikenal: ${provider}` }, { status: 400 });
    }
    if (provider === "demo") {
      return NextResponse.json({
        ok: true,
        results: [{ model: "demo-offline", ok: true, latencyMs: 1 }]
      });
    }

    const profile = PROVIDERS[provider];
    const cleanBase = validateBaseUrl(baseUrl, provider);
    const user = await getCurrentUser();
    const resolvedKey = sanitizeApiKey(await resolveServerSavedKey(user?.id || null, provider, apiKey));
    if (profile.needsKey && !resolvedKey) {
      return NextResponse.json({ ok: false, error: `API key ${profile.label} belum diisi.` }, { status: 400 });
    }

    const detected = detectProviderFromKey(resolvedKey);
    if (detected && detected !== provider && provider !== "custom") {
      return NextResponse.json(
        {
          ok: false,
          error: `API key milik ${PROVIDERS[detected].label}, bukan ${profile.label}.`
        },
        { status: 400 }
      );
    }

    const uniqueModels = Array.from(new Set(models.map((m) => m.trim()).filter(Boolean))).slice(0, 30);
    const headers = buildUpstreamHeaders(provider, resolvedKey);
    const encoder = new TextEncoder();

    // Stream NDJSON line-by-line with controlled concurrency (4 at a time)
    const stream = new ReadableStream({
      async start(controller) {
        const send = (obj: unknown) => {
          try {
            controller.enqueue(encoder.encode(`${JSON.stringify(obj)}\n`));
          } catch {
            // stream already closed
          }
        };

        send({ type: "start", total: uniqueModels.length });

        const queue = [...uniqueModels];
        const concurrency = Math.min(4, queue.length);
        let authFatal = false;

        const worker = async () => {
          while (queue.length > 0 && !req.signal.aborted && !authFatal) {
            const model = queue.shift()!;
            send({ type: "testing", model });
            const res = await probeSingleModel({
              provider,
              cleanBase,
              headers,
              model,
              timeoutMs,
              outerSignal: req.signal
            });
            send({ type: "result", ...res });
            // If key itself is completely rejected (401) across the provider, abort remaining quickly
            if (!res.ok && res.status === 401) {
              authFatal = true;
              send({
                type: "fatal",
                reason: "API key ditolak (HTTP 401) — pemindaian dihentikan agar tidak terkena rate-limit."
              });
            }
          }
        };

        await Promise.all(Array.from({ length: concurrency }, () => worker()));
        send({ type: "done" });
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-cache, no-transform"
      }
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: formatNetworkError(err) },
      { status: 502 }
    );
  }
}
