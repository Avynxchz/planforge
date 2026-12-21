import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, resolveServerSavedKey } from "@/lib/auth";
import {
  buildUpstreamHeaders,
  CURATED_MODELS,
  detectProviderFromKey,
  diagnoseUpstreamError,
  formatModelName,
  formatNetworkError,
  isLocalLoopbackUrl,
  isProviderId,
  PROVIDERS,
  safeUpstreamFetch,
  sanitizeApiKey,
  validateBaseUrl,
  type ModelCatalogItem
} from "@/lib/ai/providers";
import { checkRateLimitPersistent } from "@/lib/rate-limit-store";
import { getClientIp } from "@/lib/security";

export const runtime = "nodejs";

const ModelsRequestSchema = z.object({
  provider: z.string().min(1),
  baseUrl: z.string().optional().default(""),
  apiKey: z.string().optional().default("")
});

export async function POST(req: Request) {
  try {
    const rl = await checkRateLimitPersistent(`ai-models:${getClientIp(req)}`, 30, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: `Terlalu banyak permintaan katalog model. Coba lagi dalam ${rl.retryAfterSec} detik.` },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }
    const raw = await req.json();
    const parsed = ModelsRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Payload request tidak valid." }, { status: 400 });
    }
    const { provider, baseUrl, apiKey } = parsed.data;
    if (!isProviderId(provider)) {
      return NextResponse.json({ ok: false, error: `Provider tidak dikenal: ${provider}` }, { status: 400 });
    }
    if (provider === "demo") {
      return NextResponse.json({
        ok: true,
        source: "demo",
        models: [{ id: "demo-offline", name: "DEMO OFFLINE", contextLength: 128000, free: true }]
      });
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

    // Catch obvious provider/key prefix mismatch immediately with a helpful message
    const detected = detectProviderFromKey(resolvedKey);
    if (detected && detected !== provider && provider !== "custom") {
      return NextResponse.json(
        {
          ok: false,
          suggestedProvider: detected,
          error: `API key yang dimasukkan terdeteksi milik ${PROVIDERS[detected].label}, bukan ${profile.label}. Ganti dropdown Provider AI ke ${PROVIDERS[detected].label} lalu coba lagi.`
        },
        { status: 400 }
      );
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 25000);
    try {
      const headers = buildUpstreamHeaders(provider, resolvedKey);

      // OpenRouter /models is public (returns 200 even with an invalid key),
      // so verify authentication explicitly via /auth/key in parallel.
      let keyVerifiedByAuth = false;
      if (provider === "openrouter" && resolvedKey) {
        const authRes = await safeUpstreamFetch(
          `${cleanBase}/auth/key`,
          {
            method: "GET",
            headers,
            signal: ctrl.signal,
            cache: "no-store"
          },
          provider
        );
        if (!authRes.ok) {
          const errText = await authRes.text().catch(() => "");
          let detail = errText.slice(0, 200);
          try {
            const j = JSON.parse(errText) as { error?: { message?: string } };
            if (j.error?.message) detail = j.error.message;
          } catch {
            // keep snippet
          }
          return NextResponse.json(
            {
              ok: false,
              status: authRes.status,
              error: diagnoseUpstreamError(authRes.status, detail, provider)
            },
            { status: authRes.status >= 400 && authRes.status < 500 ? authRes.status : 502 }
          );
        }
        keyVerifiedByAuth = true;
      }

      const res = await safeUpstreamFetch(
        `${cleanBase}/models`,
        {
          method: "GET",
          headers,
          signal: ctrl.signal,
          cache: "no-store"
        },
        provider
      );

      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          const errText = await res.text().catch(() => "");
          return NextResponse.json(
            { ok: false, status: res.status, error: diagnoseUpstreamError(res.status, errText, provider) },
            { status: res.status }
          );
        }
        const curated = CURATED_MODELS[provider] || [];
        if (curated.length) {
          return NextResponse.json({
            ok: true,
            source: "curated-fallback",
            keyVerified: keyVerifiedByAuth,
            note: `Endpoint /models mengembalikan HTTP ${res.status}; memakai katalog kurasi ${profile.label}. Klik Test Model untuk verifikasi ping.`,
            models: curated
          });
        }
        return NextResponse.json(
          { ok: false, status: res.status, error: diagnoseUpstreamError(res.status, "", provider) },
          { status: 502 }
        );
      }

      const json = (await res.json()) as { data?: Array<Record<string, unknown>> };
      const rows = Array.isArray(json.data) ? json.data : [];
      const models: ModelCatalogItem[] = rows
        .filter((item) => typeof item?.id === "string" && item.id.trim().length > 0)
        .map((item) => {
          const rawId = String(item.id).trim();
          const id = provider === "gemini" ? rawId.replace(/^models\//i, "") : rawId;
          const pricing = (item.pricing && typeof item.pricing === "object" ? item.pricing : null) as
            | { prompt?: string | number; completion?: string | number }
            | null;
          const promptPrice = pricing?.prompt != null ? Number(pricing.prompt) : undefined;
          const completionPrice = pricing?.completion != null ? Number(pricing.completion) : undefined;
          const isFree =
            id.endsWith(":free") ||
            (promptPrice === 0 && completionPrice === 0) ||
            provider === "ollama";
          const rawOwnedBy =
            typeof item.owned_by === "string" && item.owned_by.trim()
              ? item.owned_by.trim()
              : undefined;
          const slashIdx = id.indexOf("/");
          const derivedPrefix =
            slashIdx > 0 ? id.slice(0, slashIdx).replace(/^~+/, "").trim() : undefined;
          const ownedBy = rawOwnedBy || derivedPrefix;
          const rawIconCandidate =
            typeof item.icon === "string"
              ? item.icon
              : typeof item.icon_url === "string"
                ? item.icon_url
                : typeof item.logo === "string"
                  ? item.logo
                  : "";
          const iconUrl = /^https:\/\/[^\s"'<>]+$/i.test(rawIconCandidate.trim())
            ? rawIconCandidate.trim()
            : undefined;
          return {
            id,
            name: formatModelName(id),
            contextLength: Number(item.context_length || item.max_model_len || 0) || null,
            ...(ownedBy ? { ownedBy } : {}),
            ...(provider === "custom" && rawOwnedBy?.toLowerCase() === "combo" ? { isCombo: true } : {}),
            ...(iconUrl ? { iconUrl } : {}),
            pricing:
              promptPrice != null || completionPrice != null
                ? { prompt: promptPrice, completion: completionPrice }
                : undefined,
            free: isFree
          };
        });

      const finalModels = models.length ? models : CURATED_MODELS[provider] || [];
      return NextResponse.json({
        ok: true,
        source: models.length ? "live" : "curated-fallback",
        keyVerified: keyVerifiedByAuth || provider !== "nvidia",
        note:
          provider === "nvidia"
            ? "Katalog NVIDIA NIM dimuat. Klik Test Model untuk memverifikasi API key secara langsung."
            : undefined,
        models: finalModels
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
          ? "Timeout 25 detik saat menghubungi provider. Cek koneksi internet atau coba ulang."
          : `Gagal menghubungi server provider: ${formatNetworkError(err)}`
      },
      { status: isAbort ? 504 : 502 }
    );
  }
}
