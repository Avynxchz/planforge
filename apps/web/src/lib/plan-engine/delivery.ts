import type { WorkerStateDisk } from "./monitor-helpers.ts";
import type { reconcileEvidence } from "./worker-evidence.ts";

export interface Delivery {
  reasonCode: "completed" | "verifying" | "human_halt" | "budget" | "waived" | "review_pending" |
    "failed_gate" | "unverified" | "unknown" | "work";
  headline: string;
  reasonText: string;
  canResume: boolean;
  retryTaskId?: string;
  acceptedGiliranCount: number;
}

// Embedded in the Supervisor too. Only consume reconciled evidence. The number
// of historical approvals is descriptive and never grants completion.
export function describeDelivery(
  state: WorkerStateDisk, evidence: ReturnType<typeof reconcileEvidence>,
  limit: string | null, running: boolean
): Delivery {
  const turn = state.giliran;
  const job = evidence.last;
  const total = evidence.contracts.size;
  const allDone = total > 0 && state.doneTasks === total;
  const accepted = new Set([...evidence.receipts].filter(r => r.assurance === "declared").map(r => r.jobId));
  const rows = Object.entries(state.tasks || {});
  // The dispatcher stops for a blocked prerequisite before a review, but a
  // failed task can itself trigger a closing review of earlier work.
  const blocked = rows.find(([, t]) => t.status === "terkendala" || t.status === "blocked");
  const retry = blocked || (!turn && rows.find(([, t]) => t.status === "gagal" || t.status === "failed"));
  const failed = rows.filter(([, t]) => ["failed", "interrupted"].includes(t.evidence?.status || "")).map(([id]) => id);
  const review = turn ? (turn.id || "GILIRAN tanpa ID") + (turn.note ? " - " + turn.note : " menunggu review") : "";
  const waived = evidence.skipped.size ? "Review dilewati manusia, belum disetujui untuk " + [...evidence.skipped].join(", ") : "";
  const blocker = [review, waived, failed.length ? "Verifikasi gagal atau terputus untuk " + failed.join(", ") : ""]
    .filter(Boolean).join(". ");
  function result(reasonCode: Delivery["reasonCode"], headline: string, action: string, canResume = false): Delivery {
    return { reasonCode, headline, reasonText: [blocker, action].filter(Boolean).join(". "),
      canResume, acceptedGiliranCount: accepted.size };
  }
  if (running) return result("verifying", "Verifikasi sedang berjalan",
    "Tunggu hasil " + (job.id || "") + ". Pantau verify_status atau node worker.mjs cli verify-status " + (job.jobId || ""));
  if (state.fullHalt || turn?.gagal) {
    const why = (state.fullHalt as { kenapa?: string })?.kenapa || turn?.gagal;
    return result("human_halt", "Review dihentikan", (typeof why === "string" ? why + ". " : "") +
      "Hanya manusia yang boleh memutuskan: node worker.mjs giliran --ulang atau --lewati (tanpa persetujuan).");
  }
  if (!total || (turn && !turn.id) || (job?.status === "running" && (!Number.isInteger(job.pid) || job.pid <= 0))) {
    return result("unknown", "Status belum dapat dipastikan", "Periksa plan dan ledger dengan node worker.mjs cli status.");
  }
  if (allDone && !turn && !waived) return result("completed", "Proyek terverifikasi",
    "Semua task dan review wajib telah lulus. Tidak ada pekerjaan tersisa.");
  if (limit) return result("budget", "Batas Worker tercapai", limit +
    ". Jangan ambil pekerjaan baru. Hanya manusia boleh meninjau batas di .planforge/gates.json" +
    (limit.includes("maxCallsPerRun") ? " atau memulai sesi dengan node worker.mjs cli new-run." : "."));
  if (waived && allDone && !turn) return result("waived", "Review belum disetujui",
    "Untuk membuka review lagi, verifikasi ulang task terkait dengan bukti baru.");
  if (retry) return {
    ...result("failed_gate", "Task " + retry[0] + " " + retry[1].status,
      "Periksa kendala " + retry[0] + " di ledger. Setelah teratasi, buka ulang dengan node worker.mjs cli retry " +
      retry[0] + " sebelum mengambil kartu.", true),
    retryTaskId: retry[0]
  };
  if (turn) return result(turn.note || failed.length ? "failed_gate" : "review_pending",
    turn.note || failed.length ? "Review perlu diperbaiki" : "Menunggu " + turn.id,
    "Ambil kartu " + turn.id + " dan selesaikan cek ulang sebelum lanjut.", true);
  if (failed.length) return result("failed_gate", "Verifikasi perlu diulang", "Perbaiki lalu verifikasi ulang.", true);
  const stale = rows.filter(([, t]) => t.evidence && t.evidence.status !== "verified");
  if (stale.length) return result("unverified", "Bukti belum berlaku",
    "Verifikasi ulang " + stale.map(([id, t]) => id + " (" + t.evidence!.status + ")").join(", ") + ".", true);
  return result(waived ? "waived" : "work", waived ? "Review belum disetujui" : "Masih ada task",
    "Periksa status Worker sebelum melanjutkan.", true);
}
