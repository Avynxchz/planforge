import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { createUserSession, setSessionCookie } from "@/lib/auth";
import { generateId, hashPassword } from "@/lib/crypto";
import { getDb, schema } from "@/lib/db";
import { checkRateLimitPersistent } from "@/lib/rate-limit-store";
import { formatSafeServerError, getClientIp } from "@/lib/security";

export const runtime = "nodejs";

const RegisterSchema = z.object({
  email: z.string().trim().email("Format email tidak valid."),
  name: z.string().trim().min(2, "Nama minimal 2 karakter.").max(64),
  password: z.string().min(6, "Password minimal 6 karakter.").max(128)
});

export async function POST(req: Request) {
  try {
    const rl = await checkRateLimitPersistent(`register:${getClientIp(req)}`, 8, 10 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: `Terlalu banyak pendaftaran. Coba lagi dalam ${rl.retryAfterSec} detik.` },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }
    const raw = await req.json();
    const parsed = RegisterSchema.safeParse(raw);
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message || "Data pendaftaran tidak valid.";
      return NextResponse.json({ ok: false, error: msg }, { status: 400 });
    }
    const email = parsed.data.email.toLowerCase();
    const db = await getDb();
    const existing = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email)).limit(1);
    if (existing.length) {
      return NextResponse.json({ ok: false, error: "Email sudah terdaftar. Silakan masuk." }, { status: 409 });
    }

    const now = new Date();
    const userId = generateId("usr");
    try {
      await db.insert(schema.users).values({
        id: userId,
        email,
        name: parsed.data.name,
        passwordHash: hashPassword(parsed.data.password),
        role: "member",
        createdAt: now,
        updatedAt: now
      });
    } catch (insertErr) {
      const msg = insertErr instanceof Error ? insertErr.message : String(insertErr);
      if (/unique|constraint/i.test(msg)) {
        return NextResponse.json({ ok: false, error: "Email sudah terdaftar. Silakan masuk." }, { status: 409 });
      }
      throw insertErr;
    }

    const sess = await createUserSession(userId);
    await setSessionCookie(sess.token, sess.expiresAt);

    return NextResponse.json({
      ok: true,
      user: { id: userId, email, name: parsed.data.name, role: "member" }
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: formatSafeServerError(err, "Gagal mendaftarkan akun. Coba lagi sesaat lagi.") },
      { status: 500 }
    );
  }
}
