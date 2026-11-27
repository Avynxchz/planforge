import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { createUserSession, setSessionCookie } from "@/lib/auth";
import { verifyPassword } from "@/lib/crypto";
import { getDb, schema } from "@/lib/db";
import { checkRateLimitPersistent } from "@/lib/rate-limit-store";
import { formatSafeServerError, getClientIp } from "@/lib/security";

export const runtime = "nodejs";

const LoginSchema = z.object({
  email: z.string().trim().email("Format email tidak valid."),
  password: z.string().min(1, "Password wajib diisi.")
});

export async function POST(req: Request) {
  try {
    const raw = await req.json();
    const parsed = LoginSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Email dan password wajib diisi." }, { status: 400 });
    }
    const email = parsed.data.email.toLowerCase();
    const rl = await checkRateLimitPersistent(`login:${getClientIp(req)}:${email}`, 12, 5 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: `Terlalu banyak percobaan masuk. Coba lagi dalam ${rl.retryAfterSec} detik.` },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }
    const db = await getDb();
    const rows = await db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
    const user = rows[0];
    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      return NextResponse.json({ ok: false, error: "Email atau password salah." }, { status: 401 });
    }

    const sess = await createUserSession(user.id);
    await setSessionCookie(sess.token, sess.expiresAt);

    return NextResponse.json({
      ok: true,
      user: { id: user.id, email: user.email, name: user.name, role: user.role }
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: formatSafeServerError(err, "Gagal memproses login. Coba lagi sesaat lagi.") },
      { status: 500 }
    );
  }
}
