"use client";

import { memo, useEffect } from "react";
import { AlertTriangle, X } from "lucide-react";
import type { PlanForgeTheme } from "@/lib/theme-context";

export interface ConfirmDialogProps {
  open: boolean;
  theme?: PlanForgeTheme;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog = memo(function ConfirmDialog({
  open,
  theme = "night",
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
  const isDay = theme === "day";

  return (
    <div
      className={`fixed inset-0 z-50 grid place-items-center p-4 ${
        isDay ? "bg-[#0f172a]/35" : "bg-black/74"
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pf-confirm-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div
        className={`w-full max-w-md overflow-hidden rounded-[22px] border shadow-2xl ${
          isDay
            ? "border-[#0f172a]/[0.10] bg-white"
            : "border-white/12 bg-[#0c0e14]"
        }`}
        style={{ contain: "layout style" }}
      >
        <div
          className={`flex items-start gap-3 border-b px-5 py-4 ${
            isDay ? "border-[#0f172a]/[0.08]" : "border-white/[0.08]"
          }`}
        >
          <div
            className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl border ${
              danger
                ? isDay
                  ? "border-rose-200 bg-rose-50 text-rose-600"
                  : "border-rose-400/30 bg-rose-500/15 text-rose-300"
                : isDay
                  ? "border-blue-200 bg-blue-50 text-[#2563eb]"
                  : "border-sky-400/30 bg-sky-500/15 text-sky-300"
            }`}
          >
            <AlertTriangle className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <h3
              id="pf-confirm-title"
              className={`text-sm font-semibold ${isDay ? "text-[#0f172a]" : "text-white"}`}
            >
              {title}
            </h3>
            <p
              className={`mt-1 text-xs leading-relaxed ${
                isDay ? "text-[#475569]" : "text-slate-400"
              }`}
            >
              {description}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Tutup dialog"
            className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border transition disabled:opacity-40 ${
              isDay
                ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#64748b] hover:text-[#0f172a]"
                : "border-white/10 bg-white/[0.04] text-slate-400 hover:text-white"
            }`}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div
          className={`flex items-center justify-end gap-2 px-5 py-3.5 ${
            isDay ? "bg-[#f8fafc]" : "bg-[#080a0f]"
          }`}
        >
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className={`h-9 rounded-full border px-4 text-xs font-medium transition disabled:opacity-50 ${
              isDay
                ? "border-[#0f172a]/[0.10] bg-white text-[#475569] hover:text-[#0f172a]"
                : "border-white/12 bg-white/[0.05] text-slate-300 hover:bg-white/10 hover:text-white"
            }`}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`h-9 rounded-full px-4 text-xs font-semibold transition disabled:opacity-50 ${
              danger
                ? "bg-rose-600 text-white hover:bg-rose-500"
                : isDay
                  ? "bg-[#0f172a] text-white hover:bg-[#1e293b]"
                  : "bg-white text-[#090b10] hover:bg-slate-100"
            }`}
          >
            {busy ? "Memproses..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
});
