import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { formatSafeServerError } from "@/lib/security";

export const runtime = "nodejs";

export async function GET() {
  try {
    const user = await getCurrentUser();
    return NextResponse.json({ ok: true, user });
  } catch (err) {
    return NextResponse.json(
      { ok: false, user: null, error: formatSafeServerError(err, "Gagal memeriksa sesi login.") },
      { status: 500 }
    );
  }
}
