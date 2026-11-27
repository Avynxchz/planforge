import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { clearSessionCookie, revokeSessionByToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { formatSafeServerError } from "@/lib/security";

export const runtime = "nodejs";

export async function POST() {
  try {
    const store = await cookies();
    const token = store.get(SESSION_COOKIE_NAME)?.value;
    if (token) await revokeSessionByToken(token);
    await clearSessionCookie();
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: formatSafeServerError(err, "Gagal keluar dari sesi akun.") },
      { status: 500 }
    );
  }
}
