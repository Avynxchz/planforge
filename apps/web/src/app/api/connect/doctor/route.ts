import { NextResponse } from "next/server";
import { z } from "zod";
import { runWorkerDiagnostics } from "@/lib/plan-engine/worker-diagnostics";
import { isLocalFsBridgeAllowed, validateSafeProjectPath } from "@/lib/security";

export const runtime = "nodejs";

const DoctorRequestSchema = z.object({
  projectDir: z.string().trim().min(3, "Masukkan path absolut folder proyek."),
  refresh: z.boolean().optional().default(false),
  agentKey: z.string().trim().optional()
});

/**
 * Local 1-click connection diagnostics & safe stale-connector refresh so users never need
 * to open a terminal and manually type `node worker.mjs doctor` or `node worker.mjs refresh`.
 */
export async function POST(req: Request) {
  try {
    if (!isLocalFsBridgeAllowed(req)) {
      return NextResponse.json(
        {
          ok: false,
          error: "Diagnostik folder lokal hanya aktif pada mode localhost."
        },
        { status: 403 }
      );
    }

    const raw = await req.json();
    const parsed = DoctorRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Path folder proyek tidak valid." }, { status: 400 });
    }

    const pathCheck = validateSafeProjectPath(parsed.data.projectDir);
    if (!pathCheck.ok) {
      return NextResponse.json({ ok: false, error: pathCheck.reason }, { status: 400 });
    }

    const diagnostics = await runWorkerDiagnostics(pathCheck.normalized, {
      forceRefresh: parsed.data.refresh,
      autoRefreshStale: !parsed.data.refresh,
      agentKey: parsed.data.agentKey
    });

    return NextResponse.json({
      ok: true,
      projectDir: pathCheck.normalized,
      diagnostics
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
