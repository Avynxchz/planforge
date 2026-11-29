import { NextResponse } from "next/server";
import { z } from "zod";
import {
  inspectGlobalMcpStatus,
  installGlobalMcpForIdes
} from "@/lib/plan-engine/global-mcp";
import { formatSafeServerError, isLocalFsBridgeAllowed } from "@/lib/security";

export const runtime = "nodejs";

const GlobalInstallSchema = z.object({
  targetKeys: z.array(z.string().trim().min(1)).optional(),
  pruneLegacy: z.boolean().optional().default(true)
});

export async function GET(req: Request) {
  try {
    if (!isLocalFsBridgeAllowed(req)) {
      return NextResponse.json(
        { ok: false, error: "Setup Global MCP hanya tersedia pada mode lokal." },
        { status: 403 }
      );
    }
    const status = inspectGlobalMcpStatus();
    return NextResponse.json({ ok: true, ...status });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: formatSafeServerError(err, "Gagal memeriksa status Global MCP.") },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    if (!isLocalFsBridgeAllowed(req)) {
      return NextResponse.json(
        { ok: false, error: "Setup Global MCP hanya tersedia pada mode lokal." },
        { status: 403 }
      );
    }
    const raw = await req.json().catch(() => ({}));
    const parsed = GlobalInstallSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "Payload instalasi Global MCP tidak valid." },
        { status: 400 }
      );
    }
    const result = installGlobalMcpForIdes({
      targetKeys: parsed.data.targetKeys,
      pruneLegacy: parsed.data.pruneLegacy
    });
    return NextResponse.json({
      ok: true,
      ...result
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: formatSafeServerError(err, "Gagal memasang Global MCP PlanForge.") },
      { status: 500 }
    );
  }
}
