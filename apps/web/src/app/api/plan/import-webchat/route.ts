import { NextResponse } from "next/server";
import { z } from "zod";
import type { DomainSelection, PlanConfig, StarterBlueprintId } from "@/lib/plan-engine/schema";
import {
  mergeWebChatContinuation,
  parseWebChatBundleText
} from "@/lib/plan-engine/webchat-bridge";
import { checkRateLimitPersistent } from "@/lib/rate-limit-store";
import { formatSafeServerError, getClientIp } from "@/lib/security";

export const runtime = "nodejs";

const MAX_RAW_CHARS = 512_000;

const ImportWebChatSchema = z.object({
  rawText: z.string().min(1, "Balasan JSON dari Web Chat belum ditempel.").max(MAX_RAW_CHARS),
  continuationText: z.string().max(MAX_RAW_CHARS).optional().default(""),
  config: z
    .object({
      idea: z.string().optional().default(""),
      projectName: z.string().optional().default(""),
      audience: z.string().optional().default(""),
      constraints: z.string().optional().default(""),
      language: z.string().optional().default("Bahasa Indonesia"),
      targetAgent: z.string().optional().default("Antigravity"),
      domainPack: z.string().optional().default("auto"),
      starterId: z.string().optional().default("")
    })
    .optional()
});

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rl = await checkRateLimitPersistent(`import-webchat:${ip}`, 30, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error: `Terlalu banyak permintaan impor. Coba lagi dalam ${rl.retryAfterSec} detik.`
        },
        { status: 429 }
      );
    }

    const raw = await req.json();
    const parsed = ImportWebChatSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: "Payload impor Web Chat tidak valid atau terlalu besar (maks 512 KB)."
        },
        { status: 400 }
      );
    }

    const { rawText, continuationText, config } = parsed.data;
    const combinedRaw = continuationText.trim()
      ? mergeWebChatContinuation(rawText, continuationText)
      : rawText;

    const cfg: PlanConfig = {
      idea: config?.idea || "",
      projectName: config?.projectName || "",
      audience: config?.audience || "",
      constraints: config?.constraints || "",
      language: config?.language || "Bahasa Indonesia",
      targetAgent: config?.targetAgent || "Antigravity",
      domainPack: (config?.domainPack || "auto") as DomainSelection,
      starterId: (config?.starterId || "") as StarterBlueprintId
    };

    const result = parseWebChatBundleText(combinedRaw, cfg);
    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: result.error,
          isTruncated: Boolean(result.isTruncated),
          continuePrompt: result.continuePrompt || ""
        },
        { status: 422 }
      );
    }

    return NextResponse.json({
      ok: true,
      bundle: result.bundle,
      health: result.health,
      domainPack: result.domainPack,
      autoFixes: result.autoFixes || [],
      stats: result.stats
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: formatSafeServerError(err, "Gagal memproses impor hasil Web Chat.") },
      { status: 500 }
    );
  }
}
