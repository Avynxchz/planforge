import { NextResponse } from "next/server";
import { z } from "zod";
import { evaluatePlanHealthV2 } from "@/lib/plan-engine/health";
import { buildErdMermaid, buildSequenceMermaid } from "@/lib/plan-engine/mermaid";
import {
  normalizePlanV2,
  parseBriefDoc,
  parsePrdDoc,
  parseRoadmapDoc,
  parseTasksDoc
} from "@/lib/plan-engine/normalize";
import type { PlanBundle, StarterBlueprintId } from "@/lib/plan-engine/schema";

export const runtime = "nodejs";

const HealthRequestSchema = z.object({
  starterId: z.string().optional().default(""),
  docs: z.object({
    brief: z.unknown().optional(),
    prd: z.unknown().optional(),
    roadmap: z.unknown().optional(),
    tasks: z.unknown().optional()
  })
});

export async function POST(req: Request) {
  try {
    const raw = await req.json();
    const parsed = HealthRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Payload health check tidak valid." }, { status: 400 });
    }
    const { starterId, docs } = parsed.data;
    const bundle: PlanBundle = {
      brief: docs.brief ? parseBriefDoc(docs.brief) : undefined,
      prd: docs.prd ? parsePrdDoc(docs.prd) : undefined,
      roadmap: docs.roadmap ? parseRoadmapDoc(docs.roadmap) : undefined,
      tasks: docs.tasks ? parseTasksDoc(docs.tasks) : undefined
    };
    const normalized = normalizePlanV2(bundle);
    const health = evaluatePlanHealthV2(normalized.bundle, starterId as StarterBlueprintId);

    return NextResponse.json({
      ok: true,
      bundle: normalized.bundle,
      fixes: normalized.fixes,
      health,
      diagrams: {
        sequence: buildSequenceMermaid(normalized.bundle.prd),
        erd: buildErdMermaid(normalized.bundle.prd)
      }
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
