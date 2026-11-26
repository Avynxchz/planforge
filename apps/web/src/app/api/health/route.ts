import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getDbClient } from "@/lib/db";
import { PROVIDERS } from "@/lib/ai/providers";

export const runtime = "nodejs";

export async function GET() {
  try {
    const client = await getDbClient();
    await client.execute("SELECT 1 AS ok");

    const repoRoot = path.resolve(process.cwd(), "../..");
    const workerExists = fs.existsSync(path.join(repoRoot, "worker.mjs"));
    const starterExists = fs.existsSync(path.join(repoRoot, "starter", "package.json"));

    return NextResponse.json({
      ok: true,
      version: "2.0.0-phase1",
      db: "connected",
      bridges: {
        workerMjs: workerExists,
        starterNextjs: starterExists
      },
      providers: Object.keys(PROVIDERS)
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
