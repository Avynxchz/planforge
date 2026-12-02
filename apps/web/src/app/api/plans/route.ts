import { NextResponse } from "next/server";
import { and, desc, isNull } from "drizzle-orm";
import { z } from "zod";
import { getCurrentUser, getOrCreateGuestId } from "@/lib/auth";
import { generateId } from "@/lib/crypto";
import { getDb, schema } from "@/lib/db";
import { buildPlanOwnerFilter } from "@/lib/plan-history";
import { formatSafeServerError } from "@/lib/security";

export const runtime = "nodejs";

const CreatePlanSchema = z.object({
  title: z
    .string()
    .transform((s) => s.trim().slice(0, 120) || "Sesi baru")
    .optional()
    .default("Sesi baru"),
  idea: z.string().optional().default(""),
  domainPack: z.string().optional().default("auto"),
  starterId: z.string().optional().default(""),
  language: z.string().optional().default("Bahasa Indonesia"),
  targetAgent: z.string().optional().default("Antigravity"),
  audience: z.string().optional().default(""),
  constraints: z.string().optional().default("")
});

function summarizeTasksFromJson(tasksJson: string | null): { total: number; done: number } {
  if (!tasksJson) return { total: 0, done: 0 };
  try {
    const parsed = JSON.parse(tasksJson) as { tasks?: Array<{ status?: string }> };
    if (!Array.isArray(parsed.tasks)) return { total: 0, done: 0 };
    const total = parsed.tasks.length;
    const done = parsed.tasks.filter((t) => t && t.status === "selesai").length;
    return { total, done };
  } catch {
    return { total: 0, done: 0 };
  }
}

export async function GET() {
  try {
    const user = await getCurrentUser();
    const guestId = user ? null : await getOrCreateGuestId();
    const db = await getDb();

    // In local development only, seamlessly adopt legacy single-user rows created before guest isolation.
    if (!user && guestId && process.env.NODE_ENV !== "production") {
      await db
        .update(schema.plans)
        .set({ guestId })
        .where(and(isNull(schema.plans.userId), isNull(schema.plans.guestId)));
    }

    const ownerFilter = buildPlanOwnerFilter(user?.id || null, guestId);
    if (!ownerFilter) {
      return NextResponse.json({ ok: true, sessions: [] });
    }

    const rows = await db
      .select({
        id: schema.plans.id,
        title: schema.plans.title,
        idea: schema.plans.idea,
        domainPack: schema.plans.domainPack,
        starterId: schema.plans.starterId,
        status: schema.plans.status,
        tasksJson: schema.plans.tasksJson,
        prdJson: schema.plans.prdJson,
        healthJson: schema.plans.healthJson,
        updatedAt: schema.plans.updatedAt,
        createdAt: schema.plans.createdAt
      })
      .from(schema.plans)
      .where(ownerFilter)
      .orderBy(desc(schema.plans.updatedAt))
      .limit(80);

    const rowsSorted = rows;
    const sessions = rowsSorted.map((r) => {
      let blockerCount = 0;
      try {
        if (r.healthJson) {
          const h = JSON.parse(r.healthJson) as { blockers?: unknown[] };
          blockerCount = Array.isArray(h.blockers) ? h.blockers.length : 0;
        }
      } catch {
        // ignore
      }
      const taskStats = summarizeTasksFromJson(r.tasksJson);
      return {
        id: r.id,
        title: r.title || "Sesi baru",
        idea: r.idea || "",
        domainPack: r.domainPack || "auto",
        starterId: r.starterId || "",
        status: r.status || "draft",
        taskCount: taskStats.total,
        doneTaskCount: taskStats.done,
        hasPrd: Boolean(r.prdJson),
        blockerCount,
        updatedAt: r.updatedAt.toISOString(),
        createdAt: r.createdAt.toISOString()
      };
    });

    return NextResponse.json({ ok: true, sessions });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: formatSafeServerError(err, "Gagal memuat daftar sesi proyek.") },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    const guestId = user ? null : await getOrCreateGuestId();
    const raw = await req.json().catch(() => ({}));
    const parsed = CreatePlanSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Payload buat sesi tidak valid." }, { status: 400 });
    }
    const db = await getDb();
    const now = new Date();
    const id = generateId("pln");
    const data = parsed.data;
    const derivedTitle =
      data.title && data.title !== "Sesi baru"
        ? data.title
        : data.idea.trim().replace(/\s+/g, " ").slice(0, 42) || "Sesi baru";

    await db.insert(schema.plans).values({
      id,
      userId: user ? user.id : null,
      guestId,
      title: derivedTitle,
      idea: data.idea,
      domainPack: data.domainPack,
      starterId: data.starterId,
      language: data.language,
      targetAgent: data.targetAgent,
      audience: data.audience,
      constraints: data.constraints,
      status: "draft",
      createdAt: now,
      updatedAt: now
    });

    return NextResponse.json({
      ok: true,
      plan: {
        id,
        title: derivedTitle,
        idea: data.idea,
        domainPack: data.domainPack,
        starterId: data.starterId,
        language: data.language,
        targetAgent: data.targetAgent,
        audience: data.audience,
        constraints: data.constraints,
        brief: null,
        prd: null,
        roadmap: null,
        tasks: null,
        health: null,
        gates: null,
        connectMeta: null,
        status: "draft",
        updatedAt: now.toISOString()
      }
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: formatSafeServerError(err, "Gagal membuat sesi proyek baru.") },
      { status: 500 }
    );
  }
}
