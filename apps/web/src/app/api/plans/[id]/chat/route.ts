import { NextResponse } from "next/server";
import { getCurrentUser, getGuestId } from "@/lib/auth";
import {
  listPlanChatMessages,
  listPlanRevisions,
  verifyOwnedPlan
} from "@/lib/plan-history";
import { formatSafeServerError } from "@/lib/security";

export const runtime = "nodejs";

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const user = await getCurrentUser();
    const guestId = user ? null : await getGuestId();
    const owned = await verifyOwnedPlan(id, user?.id || null, guestId);
    if (!owned) {
      return NextResponse.json({ ok: false, error: "Sesi tidak ditemukan." }, { status: 404 });
    }

    const [messages, revisions] = await Promise.all([
      listPlanChatMessages(id),
      listPlanRevisions(id)
    ]);

    return NextResponse.json({ ok: true, messages, revisions });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: formatSafeServerError(err, "Gagal memuat riwayat chat sesi.") },
      { status: 500 }
    );
  }
}
