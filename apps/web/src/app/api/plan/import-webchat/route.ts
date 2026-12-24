import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, getGuestId, getOrCreateGuestId } from "@/lib/auth";
import { generateId } from "@/lib/crypto";
import { getDb, schema } from "@/lib/db";
import { defaultGatesConfig } from "@/lib/plan-engine/connect-bundle";
import type { DomainSelection, PlanConfig, StarterBlueprintId } from "@/lib/plan-engine/schema";
import {
  mergeWebChatContinuation,
  parseWebChatBundleText
} from "@/lib/plan-engine/webchat-bridge";
import {
  commitPlan,
  seedInitialPlanHistoryAndSnapshot,
  verifyOwnedPlan
} from "@/lib/plan-history";
import { checkRateLimitPersistent } from "@/lib/rate-limit-store";
import { formatSafeServerError, getClientIp } from "@/lib/security";

export const runtime = "nodejs";

const MAX_RAW_CHARS = 512_000;

const ImportWebChatSchema = z.object({
  planId: z.string().optional().default(""),
  sourceLabel: z.string().trim().max(80).optional().default("Web Chat / JSON"),
  persistSession: z.boolean().optional().default(true),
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

    const { planId: reqPlanId, sourceLabel, persistSession, rawText, continuationText, config } =
      parsed.data;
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
    if (!result.ok || !result.bundle) {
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

    if (result.isStep1Only) {
      if (continuationText.trim()) {
        return NextResponse.json(
          {
            ok: false,
            error:
              'Bagian 2 belum memuat daftar tasks JSON yang valid. Pastikan kamu menempel balasan dari Prompt Langkah 2 ({ "tasks": { "tasks": [...] } }).'
          },
          { status: 422 }
        );
      }
      return NextResponse.json(
        {
          ok: false,
          isStep1Only: true,
          step1Notice: result.step1Notice || "",
          partialBundle: result.bundle,
          error: result.step1Notice || "Bagian 1 berhasil terbaca! Lanjutkan ke Langkah 2 untuk menghasilkan Tasks."
        },
        { status: 202 }
      );
    }

    const bundle = result.bundle;
    const resolvedTitle = (
      bundle.prd?.project_name ||
      bundle.brief?.project_name ||
      cfg.projectName ||
      cfg.idea.trim().replace(/\s+/g, " ").slice(0, 42) ||
      "Sesi Web Chat"
    )
      .trim()
      .slice(0, 118);

    let savedPlanId = "";
    let revision: string | null = null;
    let messages: Awaited<ReturnType<typeof seedInitialPlanHistoryAndSnapshot>>["messages"] = [];
    let revisions: Awaited<ReturnType<typeof seedInitialPlanHistoryAndSnapshot>>["revisions"] = [];

    if (persistSession) {
      const user = await getCurrentUser();
      const guestId = user ? null : reqPlanId ? (await getGuestId()) || (await getOrCreateGuestId()) : await getOrCreateGuestId();
      const db = await getDb();
      const now = new Date();
      const effectiveIdea =
        cfg.idea.trim() || bundle.prd?.one_liner || bundle.brief?.one_liner || resolvedTitle;
      const effectiveDomain =
        cfg.domainPack === "auto" ? result.domainPack || "auto" : cfg.domainPack;

      const existing = reqPlanId
        ? await verifyOwnedPlan(reqPlanId, user?.id || null, guestId)
        : null;

      if (reqPlanId && !existing) return NextResponse.json({ ok: false, error: "Sesi tidak ditemukan." }, { status: 404 });
      if (existing && existing.updatedAt.toISOString() !== raw.revision) return NextResponse.json({ ok: false, error: "Sesi berubah. Muat ulang sesi." }, { status: 409 });
      if (existing) {
        revision = await commitPlan(existing, {
            title: resolvedTitle,
            idea: effectiveIdea,
            domainPack: effectiveDomain,
            starterId: cfg.starterId,
            language: cfg.language,
            targetAgent: cfg.targetAgent,
            audience: cfg.audience || bundle.brief?.audience || existing.audience,
            constraints: cfg.constraints || existing.constraints,
            briefJson: bundle.brief ? JSON.stringify(bundle.brief) : existing.briefJson,
            prdJson: bundle.prd ? JSON.stringify(bundle.prd) : existing.prdJson,
            roadmapJson: bundle.roadmap ? JSON.stringify(bundle.roadmap) : existing.roadmapJson,
            tasksJson: bundle.tasks ? JSON.stringify(bundle.tasks) : existing.tasksJson,
            healthJson: result.health ? JSON.stringify(result.health) : existing.healthJson,
            status: "ready"
        });
        if (!revision) return NextResponse.json({ ok: false, error: "Sesi berubah. Muat ulang sesi." }, { status: 409 });
        savedPlanId = existing.id;
      } else {
        revision = now.toISOString();
        savedPlanId = generateId("pln");
        await db.insert(schema.plans).values({
          id: savedPlanId,
          userId: user ? user.id : null,
          guestId,
          title: resolvedTitle,
          idea: effectiveIdea,
          domainPack: effectiveDomain || "auto",
          starterId: cfg.starterId || "",
          language: cfg.language,
          targetAgent: cfg.targetAgent,
          audience: cfg.audience || bundle.brief?.audience || "",
          constraints: cfg.constraints || "",
          briefJson: bundle.brief ? JSON.stringify(bundle.brief) : null,
          prdJson: bundle.prd ? JSON.stringify(bundle.prd) : null,
          roadmapJson: bundle.roadmap ? JSON.stringify(bundle.roadmap) : null,
          tasksJson: bundle.tasks ? JSON.stringify(bundle.tasks) : null,
          healthJson: result.health ? JSON.stringify(result.health) : null,
          gatesJson: JSON.stringify(defaultGatesConfig("agy")),
          status: "ready",
          createdAt: now,
          updatedAt: now
        });
      }

      const cleanLabel = sourceLabel || "Web Chat / JSON";
      const seeded = await seedInitialPlanHistoryAndSnapshot({
        planId: savedPlanId,
        sourceLabel: `webchat:${cleanLabel}`,
        userPromptSummary: `[Impor ${cleanLabel}] ${effectiveIdea}`,
        assistantSummary: `Rencana "${resolvedTitle}" berhasil dimuat dari ${cleanLabel}: ${result.stats?.features || 0} fitur · ${result.stats?.tasks || 0} task (Skor Health ${result.stats?.healthScore ?? 100}/100). Tersimpan permanen ke Recent Sessions & Riwayat Revisi.`,
        changedStages: ["prd", "roadmap", "tasks", "health"],
        syncLog: (result.autoFixes || []).slice(0, 6),
        snapshotNote: `Impor ${cleanLabel} (${resolvedTitle.slice(0, 48)})`,
        snapshot: {
          title: resolvedTitle,
          domainPack: effectiveDomain || "auto",
          starterId: cfg.starterId || "",
          brief: bundle.brief || null,
          prd: bundle.prd || null,
          roadmap: bundle.roadmap || null,
          tasks: bundle.tasks || null,
          health: result.health || null
        }
      });
      messages = seeded.messages;
      revisions = seeded.revisions;
    }

    return NextResponse.json({
      ok: true,
      planId: savedPlanId || null,
      revision,
      title: resolvedTitle,
      bundle,
      health: result.health,
      domainPack: result.domainPack,
      autoFixes: result.autoFixes || [],
      stats: result.stats,
      messages,
      revisions
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: formatSafeServerError(err, "Gagal memproses impor hasil Web Chat.") },
      { status: 500 }
    );
  }
}
