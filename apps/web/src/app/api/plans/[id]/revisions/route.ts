import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, getGuestId } from "@/lib/auth";
import {
  listPlanRevisions,
  restorePlanRevision,
  snapshotPlanRevision,
  PlanConflict,
  verifyOwnedPlan,
  type RevisionSnapshot
} from "@/lib/plan-history";
import type { BriefDoc, HealthReport, PrdDoc, RoadmapDoc, TasksDoc } from "@/lib/plan-engine/schema";
import { formatSafeServerError } from "@/lib/security";

export const runtime = "nodejs";

const RevisionActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("restore"),
    revisionId: z.string().min(1)
  }),
  z.object({
    action: z.literal("snapshot"),
    note: z.string().trim().max(160).optional().default("Snapshot manual")
  })
]);

function safeParse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const user = await getCurrentUser();
    const guestId = user ? null : await getGuestId();
    const raw = await req.json();
    const parsed = RevisionActionSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "Payload aksi revisi tidak valid." },
        { status: 400 }
      );
    }

    if (parsed.data.action === "snapshot") {
      const row = await verifyOwnedPlan(id, user?.id || null, guestId);
      if (!row) {
        return NextResponse.json({ ok: false, error: "Sesi tidak ditemukan." }, { status: 404 });
      }
      const snap: RevisionSnapshot = {
        title: row.title,
        domainPack: row.domainPack,
        starterId: row.starterId,
        brief: safeParse<BriefDoc>(row.briefJson),
        prd: safeParse<PrdDoc>(row.prdJson),
        roadmap: safeParse<RoadmapDoc>(row.roadmapJson),
        tasks: safeParse<TasksDoc>(row.tasksJson),
        health: safeParse<HealthReport>(row.healthJson)
      };
      const revisionId = await snapshotPlanRevision(id, parsed.data.note || "Snapshot manual", snap);
      const revisions = await listPlanRevisions(id);
      return NextResponse.json({ ok: true, revisionId, revisions });
    }

    if (!raw.revision) throw new PlanConflict();
    const restored = await restorePlanRevision(id, parsed.data.revisionId, user?.id || null, guestId, raw.revision);
    if (!restored) {
      return NextResponse.json({ ok: false, error: "Revisi tidak ditemukan." }, { status: 404 });
    }

    return NextResponse.json({
      ok: true,
      revision: restored.revision,
      snapshot: restored.snapshot,
      revisions: restored.revisions,
      messages: restored.messages
    });
  } catch (err) {
    if (err instanceof PlanConflict) return NextResponse.json({ ok: false, error: "Sesi berubah atau sedang disimpan. Muat ulang sesi." }, { status: 409 });
    return NextResponse.json(
      { ok: false, error: formatSafeServerError(err, "Gagal memproses revisi sesi.") },
      { status: 500 }
    );
  }
}
