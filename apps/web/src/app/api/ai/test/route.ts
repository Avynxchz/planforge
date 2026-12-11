import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, resolveServerSavedKey } from "@/lib/auth";
import {
  buildUpstreamHeaders,
  detectProviderFromKey,
  diagnoseUpstreamError,
  formatModelName,
  formatNetworkError,
  isLocalLoopbackUrl,
  isProviderId,
  PROVIDERS,
  safeUpstreamFetch,
  sanitizeApiKey,
  usesMaxCompletionTokens,
  validateBaseUrl
} from "@/lib/ai/providers";
import { checkRateLimitPersistent } from "@/lib/rate-limit-store";
import { getClientIp } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 60;

const TestModelSchema = z.object({
  provider: z.string().min(1),
  baseUrl: z.string().optional().default(""),
  apiKey: z.string().optional().default(""),
  model: z.string().min(1)
});

function parseErrorDetail(text: string): string {
  const snippet = text.slice(0, 260);
  try {
    const parsedErr = JSON.parse(text) as {
      error?: { message?: string } | string;
      message?: string;
      detail?: string;
    };
    if (typeof parsedErr.error === "string") return parsedErr.error.slice(0, 260);
    if (parsedErr.error?.message) return parsedErr.error.message.slice(0, 260);
    if (parsedErr.message) return parsedErr.message.slice(0, 260);
    if (parsedErr.detail) return parsedErr.detail.slice(0, 260);
  } catch {
    // keep raw snippet
  }
  return snippet;
}

export async function POST(req: Request) {
  try {
    const rl = await checkRateLimitPersistent(`ai-test:${getClientIp(req)}`, 30, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: `Terlalu banyak uji model. Coba lagi dalam ${rl.retryAfterSec} detik.` },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }
    const raw = await req.json();
    const parsed = TestModelSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Provider dan model wajib diisi." }, { status: 400 });
    }
    const { provider, baseUrl, apiKey, model } = parsed.data;
    if (!isProviderId(provider)) {
      return NextResponse.json({ ok: false, error: `Provider tidak dikenal: ${provider}` }, { status: 400 });
    }
    if (provider === "demo") {
      return NextResponse.json({ ok: true, latencyMs: 0, model: "demo-offline", reply: "OK" });
    }

    const profile = PROVIDERS[provider];
    const cleanBase = validateBaseUrl(baseUrl, provider);
    const user = await getCurrentUser();
    const rawResolved = await resolveServerSavedKey(user?.id || null, provider, apiKey);
    const resolvedKey = sanitizeApiKey(rawResolved);
    const isLocalCustom = provider === "custom" && isLocalLoopbackUrl(cleanBase);
    if (profile.needsKey && !isLocalCustom && !resolvedKey) {
      return NextResponse.json({ ok: false, error: `API key ${profile.label} belum diisi.` }, { status: 400 });
    }

    const detected = detectProviderFromKey(resolvedKey);
    if (detected && detected !== provider && provider !== "custom") {
      return NextResponse.json(
        {
          ok: false,
          suggestedProvider: detected,
          error: `API key yang dimasukkan terdeteksi milik ${PROVIDERS[detected].label}, bukan ${profile.label}. Ganti dropdown Provider AI ke ${PROVIDERS[detected].label}.`
        },
        { status: 400 }
      );
    }

    const started = Date.now();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 45000);
    try {
      const headers = buildUpstreamHeaders(provider, resolvedKey);
      const isAnthropic = profile.wireFormat === "anthropic";
      const url = isAnthropic ? `${cleanBase}/messages` : `${cleanBase}/chat/completions`;
      const cleanModel = model.trim();

      const buildPayload = (tokenMode: "max_tokens" | "max_completion_tokens" | "none") => {
        if (isAnthropic) {
          return {
            model: cleanModel,
            max_tokens: 64,
            messages: [{ role: "user", content: "Reply with OK" }]
          };
        }
        const payload: Record<string, unknown> = {
          model: cleanModel,
          stream: false,
          messages: [{ role: "user", content: "Reply with OK" }]
        };
        if (tokenMode === "max_completion_tokens") payload.max_completion_tokens = 64;
        else if (tokenMode === "max_tokens") payload.max_tokens = 64;
        return payload;
      };

      const initialTokenMode = usesMaxCompletionTokens(provider, cleanModel)
        ? "max_completion_tokens"
        : "max_tokens";

      let res = await safeUpstreamFetch(
        url,
        {
          method: "POST",
          headers,
          body: JSON.stringify(buildPayload(initialTokenMode)),
          signal: ctrl.signal,
          cache: "no-store"
        },
        provider
      );

      // Automatic retry if provider rejects max_tokens / max_completion_tokens parameter shape
      if (!res.ok && !isAnthropic && (res.status === 400 || res.status === 422)) {
        const firstErrText = await res.text().catch(() => "");
        if (/max_completion_tokens|max_tokens/i.test(firstErrText)) {
          const fallbackMode =
            initialTokenMode === "max_tokens" ? "max_completion_tokens" : "none";
          res = await safeUpstreamFetch(
            url,
            {
              method: "POST",
              headers,
              body: JSON.stringify(buildPayload(fallbackMode)),
              signal: ctrl.signal,
              cache: "no-store"
            },
            provider
          );
        } else {
          const latencyMs = Math.max(1, Date.now() - started);
          const detail = parseErrorDetail(firstErrText);
          return NextResponse.json(
            { ok: false, status: res.status, latencyMs, error: diagnoseUpstreamError(res.status, detail, provider) },
            { status: res.status }
          );
        }
      }

      const latencyMs = Math.max(1, Date.now() - started);

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        const detail = parseErrorDetail(text);
        return NextResponse.json(
          { ok: false, status: res.status, latencyMs, error: diagnoseUpstreamError(res.status, detail, provider) },
          { status: res.status >= 400 && res.status < 500 ? res.status : 502 }
        );
      }

      const data = (await res.json()) as Record<string, unknown>;
      let reply = "OK";
      if (isAnthropic && Array.isArray(data.content)) {
        const first = data.content[0] as { text?: string } | undefined;
        if (first?.text) reply = first.text.trim().slice(0, 40);
      } else if (Array.isArray(data.choices)) {
        const first = data.choices[0] as
          | { message?: { content?: string | null; reasoning_content?: string | null; reasoning?: string | null } }
          | undefined;
        const msg = first?.message;
        const rawReply = msg?.content || msg?.reasoning_content || msg?.reasoning || "";
        if (rawReply) reply = String(rawReply).trim().slice(0, 40);
      }

      const responseModel =
        (typeof data.model === "string" && data.model.trim()) ||
        res.headers.get("x-9router-model") ||
        res.headers.get("x-model") ||
        cleanModel;

      return NextResponse.json({
        ok: true,
        latencyMs,
        model: cleanModel,
        modelUsed: responseModel,
        modelLabel: formatModelName(cleanModel),
        reply
      });
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return NextResponse.json(
      {
        ok: false,
        error: isAbort
          ? "Timeout 45 detik saat menguji model (server model sedang padat atau cold-start). Coba ulang atau ganti model lebih cepat."
          : `Gagal menghubungi server provider: ${formatNetworkError(err)}`
      },
      { status: isAbort ? 504 : 502 }
    );
  }
}
