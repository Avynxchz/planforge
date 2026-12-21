import { NextResponse } from "next/server";
import { z } from "zod";
import { PlanDocsSchema } from "@/app/api/plan-request";
import { evaluatePlanHealthV2 } from "@/lib/plan-engine/health";
import { buildErdMermaid, buildSequenceMermaid } from "@/lib/plan-engine/mermaid";
import { normalizePlanV2, parsePlanBundle } from "@/lib/plan-engine/normalize";
import type { StarterBlueprintId } from "@/lib/plan-engine/schema";

export const runtime = "nodejs";

const HealthRequestSchema = z.object({
  starterId: z.string().optional().default(""),
  docs: PlanDocsSchema
});

export async function POST(req: Request) {
  try {
    const raw = await req.json();
    const parsed = HealthRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Payload health check tidak valid." }, { status: 400 });
    }
    const { starterId, docs } = parsed.data;
    const bundle = parsePlanBundle(docs);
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
