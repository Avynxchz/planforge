"use client";

import { useEffect } from "react";
import { AlertTriangle, X } from "lucide-react";

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Lanjutkan",
  cancelLabel = "Batal",
  danger = false,
  busy = false,
  onConfirm,
  onCancel
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pf-confirm-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div className="glass-strong w-full max-w-md overflow-hidden rounded-2xl border border-white/15 shadow-2xl">
        <div className="flex items-start gap-3 border-b border-white/10 px-5 py-4">
          <div
            className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl border ${
              danger
                ? "border-rose-400/30 bg-rose-500/15 text-rose-300"
                : "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]"
            }`}
          >
            <AlertTriangle className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 id="pf-confirm-title" className="text-sm font-semibold text-white">
              {title}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[#a5a8b8]">{description}</p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Tutup dialog"
            className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.04] text-[#a5a8b8] transition hover:text-white disabled:opacity-40"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center justify-end gap-2 bg-black/25 px-5 py-3.5">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="h-9 rounded-xl border border-white/12 bg-white/[0.05] px-4 text-xs font-medium text-[#cfd4e6] transition hover:bg-white/10 hover:text-white disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`h-9 rounded-xl px-4 text-xs font-semibold transition disabled:opacity-50 ${
              danger
                ? "bg-rose-500 text-white hover:bg-rose-400"
                : "bg-white text-[#0e0f15] hover:bg-[#e5e8f4]"
            }`}
          >
            {busy ? "Memproses..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
