import { NextResponse } from "next/server";
import { z } from "zod";
import { createSubFolder, listDirectoryFolders } from "@/lib/local-dir-browser";
import { checkRateLimitPersistent } from "@/lib/rate-limit-store";
import { formatSafeServerError, getClientIp, isLocalFsBridgeAllowed } from "@/lib/security";

export const runtime = "nodejs";

const BrowseDirRequestSchema = z.object({
  action: z.enum(["list", "mkdir"]).optional().default("list"),
  dir: z.string().optional().default(""),
  name: z.string().optional().default(""),
  showHidden: z.boolean().optional().default(false)
});

/**
 * Instant (< 5ms) local directory browser for localhost Connect IDE flow.
 * Strictly blocked on cloud/production deployments via isLocalFsBridgeAllowed.
 */
export async function POST(req: Request) {
  try {
    if (!isLocalFsBridgeAllowed(req)) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Browser folder lokal hanya tersedia saat PlanForge berjalan di komputer lokal (localhost). Untuk mode cloud, gunakan tombol Unduh Bundel .zip."
        },
        { status: 403 }
      );
    }

    const rl = await checkRateLimitPersistent(`browse-dir:${getClientIp(req)}`, 120, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: `Terlalu banyak permintaan jelajah folder. Coba lagi dalam ${rl.retryAfterSec} detik.` },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }

    let raw: unknown = {};
    try {
      raw = await req.json();
    } catch {
      raw = {};
    }

    const parsed = BrowseDirRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Payload browse folder tidak valid." }, { status: 400 });
    }

    const input = parsed.data;

    if (input.action === "mkdir") {
      const created = createSubFolder(input.dir, input.name);
      if (!created.ok) {
        return NextResponse.json({ ok: false, error: created.error }, { status: 400 });
      }
      const listing = listDirectoryFolders(created.path, input.showHidden);
      return NextResponse.json({
        ok: true,
        createdPath: created.path,
        ...listing
      });
    }

    const listing = listDirectoryFolders(input.dir, input.showHidden);
    return NextResponse.json({
      ok: true,
      ...listing
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: formatSafeServerError(err, "Gagal membaca folder lokal.") },
      { status: 500 }
    );
  }
}
