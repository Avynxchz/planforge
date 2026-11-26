import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { encryptSecret, generateId, maskApiKey } from "@/lib/crypto";
import { getDb, schema } from "@/lib/db";
import { isProviderId, sanitizeApiKey, validateBaseUrl } from "@/lib/ai/providers";

export const runtime = "nodejs";

const SaveKeySchema = z.object({
  provider: z.string().min(1),
  baseUrl: z.string().optional().default(""),
  apiKey: z.string().min(4, "API key terlalu pendek.")
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: true, keys: [] });
  const db = await getDb();
  const rows = await db
    .select({
      provider: schema.providerKeys.provider,
      baseUrl: schema.providerKeys.baseUrl,
      keyHint: schema.providerKeys.keyHint,
      updatedAt: schema.providerKeys.updatedAt
    })
    .from(schema.providerKeys)
    .where(eq(schema.providerKeys.userId, user.id));
  return NextResponse.json({ ok: true, keys: rows });
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Masuk akun terlebih dahulu untuk menyimpan key terenkripsi di server." }, { status: 401 });
    }
    const raw = await req.json();
    const parsed = SaveKeySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: parsed.error.issues[0]?.message || "Data key tidak valid." }, { status: 400 });
    }
    const { provider, baseUrl, apiKey } = parsed.data;
    if (!isProviderId(provider)) {
      return NextResponse.json({ ok: false, error: "Provider tidak dikenal." }, { status: 400 });
    }
    const cleanBase = validateBaseUrl(baseUrl, provider);
    const cleanKey = sanitizeApiKey(apiKey);
    if (cleanKey.length < 4) {
      return NextResponse.json({ ok: false, error: "API key terlalu pendek setelah dibersihkan." }, { status: 400 });
    }
    const encryptedKey = encryptSecret(cleanKey);
    const keyHint = maskApiKey(cleanKey);
    const now = new Date();
    const db = await getDb();

    const existing = await db
      .select({ id: schema.providerKeys.id })
      .from(schema.providerKeys)
      .where(and(eq(schema.providerKeys.userId, user.id), eq(schema.providerKeys.provider, provider)))
      .limit(1);

    if (existing[0]) {
      await db
        .update(schema.providerKeys)
        .set({ baseUrl: cleanBase, encryptedKey, keyHint, updatedAt: now })
        .where(eq(schema.providerKeys.id, existing[0].id));
    } else {
      await db.insert(schema.providerKeys).values({
        id: generateId("key"),
        userId: user.id,
        provider,
        baseUrl: cleanBase,
        encryptedKey,
        keyHint,
        updatedAt: now
      });
    }

    return NextResponse.json({ ok: true, provider, keyHint });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const { searchParams } = new URL(req.url);
  const provider = searchParams.get("provider") || "";
  if (!provider) return NextResponse.json({ ok: false, error: "Parameter provider wajib diisi." }, { status: 400 });
  const db = await getDb();
  await db
    .delete(schema.providerKeys)
    .where(and(eq(schema.providerKeys.userId, user.id), eq(schema.providerKeys.provider, provider)));
  return NextResponse.json({ ok: true });
}
