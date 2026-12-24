import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getCurrentUser, getGuestId } from "@/lib/auth";
import { getDb, schema } from "@/lib/db";
import { readGatesConfig } from "@/lib/plan-engine/gates-config";
import { PRD_SECTIONS, readPrdPrefix } from "@/lib/plan-engine/prd-sections";
import { buildPlanOwnerFilter, extendsPrdDraft, commitPlan } from "@/lib/plan-history";
import { formatSafeServerError } from "@/lib/security";

export const runtime = "nodejs";

const UpdatePlanSchema = z.object({
  revision: z.string().optional(),
  title: z
    .string()
    .transform((s) => s.trim().slice(0, 120) || "Sesi baru")
    .optional(),
  idea: z.string().optional(),
  domainPack: z.string().optional(),
  starterId: z.string().optional(),
  language: z.string().optional(),
  targetAgent: z.string().optional(),
  audience: z.string().optional(),
  constraints: z.string().optional(),
  status: z.string().optional(),
  brief: z.unknown().nullable().optional(),
  prd: z.unknown().nullable().optional(),
  prdDraft: z.object({
    context: z.string(), parts: z.array(z.unknown()).max(PRD_SECTIONS.length), raw: z.string().optional()
  }).nullable().optional(),
  roadmap: z.unknown().nullable().optional(),
  tasks: z.unknown().nullable().optional(),
  health: z.unknown().nullable().optional(),
  gates: z.unknown().nullable().optional(),
  connectMeta: z.unknown().nullable().optional()
});

function safeParse<T = unknown>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const user = await getCurrentUser();
    const guestId = user ? null : await getGuestId();
    const ownerFilter = buildPlanOwnerFilter(user?.id || null, guestId);
    if (!ownerFilter) {
      return NextResponse.json({ ok: false, error: "Sesi tidak ditemukan." }, { status: 404 });
    }
    const db = await getDb();
    const rows = await db
      .select()
      .from(schema.plans)
      .where(and(eq(schema.plans.id, id), ownerFilter))
      .limit(1);
    const row = rows[0];
    if (!row) return NextResponse.json({ ok: false, error: "Sesi tidak ditemukan." }, { status: 404 });

    const storedGates = safeParse(row.gatesJson);
    const gates = storedGates === null ? null : readGatesConfig(storedGates);
    if (row.gatesJson && !gates) {
      return NextResponse.json({ ok: false, error: "Konfigurasi gates tidak valid." }, { status: 422 });
    }
    return NextResponse.json({
      ok: true,
      plan: {
        id: row.id,
        title: row.title,
        idea: row.idea,
        domainPack: row.domainPack,
        starterId: row.starterId,
        language: row.language,
        targetAgent: row.targetAgent,
        audience: row.audience,
        constraints: row.constraints,
        status: row.status,
        brief: safeParse(row.briefJson),
        prd: safeParse(row.prdJson),
        prdDraft: safeParse(row.prdDraftJson),
        roadmap: safeParse(row.roadmapJson),
        tasks: safeParse(row.tasksJson),
        health: safeParse(row.healthJson),
        gates,
        connectMeta: safeParse(row.connectMetaJson),
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString()
      }
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: formatSafeServerError(err, "Gagal memuat detail sesi.") },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const user = await getCurrentUser();
    const guestId = user ? null : await getGuestId();
    const ownerFilter = buildPlanOwnerFilter(user?.id || null, guestId);
    if (!ownerFilter) {
      return NextResponse.json({ ok: false, error: "Sesi tidak ditemukan." }, { status: 404 });
    }
    const raw = await req.json();
    const parsed = UpdatePlanSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Payload update sesi tidak valid." }, { status: 400 });
    }
    const db = await getDb();
    const existing = await db
      .select()
      .from(schema.plans)
      .where(and(eq(schema.plans.id, id), ownerFilter))
      .limit(1);
    if (!existing[0]) {
      return NextResponse.json({ ok: false, error: "Sesi tidak ditemukan." }, { status: 404 });
    }

    const d = parsed.data;
    if (!d.revision) return NextResponse.json({ ok: false, error: "Muat ulang sesi sebelum menyimpan." }, { status: 428 });
    if (d.revision !== existing[0].updatedAt.toISOString()) {
      return NextResponse.json({ ok: false, error: "Sesi berubah. Salin perubahan lokal sebelum memuat ulang." }, { status: 409 });
    }
    if (d.prdDraft) {
      try {
        readPrdPrefix(d.prdDraft.parts);
      } catch {
        return NextResponse.json({ ok: false, error: "Bagian PRD tidak valid." }, { status: 400 });
      }
      if (!extendsPrdDraft(existing[0], d.prdDraft) || (existing[0].prdJson && d.prd === null)) {
        return NextResponse.json({ ok: false, error: "Progres PRD berubah. Muat ulang sesi." }, { status: 409 });
      }
    }
    const patch: Partial<typeof schema.plans.$inferSelect> = {};
    if (d.title !== undefined) patch.title = d.title;
    if (d.idea !== undefined) patch.idea = d.idea;
    if (d.domainPack !== undefined) patch.domainPack = d.domainPack;
    if (d.starterId !== undefined) patch.starterId = d.starterId;
    if (d.language !== undefined) patch.language = d.language;
    if (d.targetAgent !== undefined) patch.targetAgent = d.targetAgent;
    if (d.audience !== undefined) patch.audience = d.audience;
    if (d.constraints !== undefined) patch.constraints = d.constraints;
    if (d.status !== undefined) patch.status = d.status;
    if (d.brief !== undefined) patch.briefJson = d.brief !== null ? JSON.stringify(d.brief) : null;
    if (d.prd !== undefined) patch.prdJson = d.prd !== null ? JSON.stringify(d.prd) : null;
    if (d.prdDraft !== undefined) patch.prdDraftJson = d.prdDraft !== null ? JSON.stringify(d.prdDraft) : null;
    if (d.roadmap !== undefined) patch.roadmapJson = d.roadmap !== null ? JSON.stringify(d.roadmap) : null;
    if (d.tasks !== undefined) patch.tasksJson = d.tasks !== null ? JSON.stringify(d.tasks) : null;
    if (d.health !== undefined) patch.healthJson = d.health !== null ? JSON.stringify(d.health) : null;
    if (d.gates !== undefined) {
      const gates = readGatesConfig(d.gates);
      if (!gates) return NextResponse.json({ ok: false, error: "Konfigurasi gates tidak valid." }, { status: 400 });
      patch.gatesJson = d.gates === null ? null : JSON.stringify(gates);
    }
    if (d.connectMeta !== undefined) patch.connectMetaJson = d.connectMeta !== null ? JSON.stringify(d.connectMeta) : null;

    if (!Object.keys(patch).length) return NextResponse.json({ ok: false, error: "Tidak ada perubahan." }, { status: 400 });
    const revision = await commitPlan(existing[0], patch);
    if (!revision) {
      return NextResponse.json({ ok: false, error: "Progres sesi berubah. Muat ulang sesi." }, { status: 409 });
    }
    return NextResponse.json({ ok: true, id, revision });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: formatSafeServerError(err, "Gagal menyimpan perubahan sesi.") },
      { status: 500 }
    );
  }
}

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const user = await getCurrentUser();
    const guestId = user ? null : await getGuestId();
    const ownerFilter = buildPlanOwnerFilter(user?.id || null, guestId);
    if (!ownerFilter) {
      return NextResponse.json({ ok: false, error: "Sesi tidak ditemukan." }, { status: 404 });
    }
    const db = await getDb();
    const existing = await db
      .select({ id: schema.plans.id })
      .from(schema.plans)
      .where(and(eq(schema.plans.id, id), ownerFilter))
      .limit(1);
    if (!existing[0]) {
      return NextResponse.json({ ok: false, error: "Sesi tidak ditemukan." }, { status: 404 });
    }
    await db.delete(schema.planRevisions).where(eq(schema.planRevisions.planId, id));
    await db.delete(schema.chatMessages).where(eq(schema.chatMessages.planId, id));
    await db.delete(schema.plans).where(and(eq(schema.plans.id, id), ownerFilter));
    return NextResponse.json({ ok: true, id });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: formatSafeServerError(err, "Gagal menghapus sesi.") },
      { status: 500 }
    );
  }
}
