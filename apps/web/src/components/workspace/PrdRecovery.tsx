"use client";

import { useEffect, useState } from "react";
import type { ActivePlanRecord, PrdDraftSnapshot } from "../types";
import type { StudioSurfaceTone } from "./WorkspaceHeader";
import { extractJson } from "../../lib/plan-engine/normalize";
import { PRD_SECTIONS, readPrdPrefix, readPrdSection } from "../../lib/plan-engine/prd-sections";
import { loadPrdCheckpoint, savePrdCheckpoint, type PrdCheckpoint } from "./prd-checkpoint";

interface RecoveryProps {
  plan: ActivePlanRecord;
  failed: boolean;
  surfaceTone?: StudioSurfaceTone;
  outputLimit?: number;
  onResume: () => void;
  onLocalSave: (draft: PrdDraftSnapshot) => void;
}

export function PrdRecovery({
  plan,
  failed,
  surfaceTone = "night",
  outputLimit,
  onResume,
  onLocalSave
}: RecoveryProps) {
  const isDay = surfaceTone === "day";
  const [draft, setDraft] = useState<PrdCheckpoint | null>(null);
  useEffect(() => {
    setDraft(loadPrdCheckpoint(plan));
  }, [plan]);

  const showResetNotice = Boolean(draft?.invalidatedByContextChange && !plan.prd && draft.parts.length === 0);
  if (
    !draft ||
    (!failed && !draft.parts.length && draft.raw === undefined && !showResetNotice)
  ) {
    return null;
  }

  const index = draft.parts.length;
  const current = PRD_SECTIONS[index];

  const cardCls = isDay
    ? "mb-4 grid gap-3.5 rounded-2xl border border-[#0f172a]/15 bg-white p-5 text-[#0f172a] shadow-sm"
    : "mb-4 grid gap-3.5 rounded-2xl border border-white/15 bg-[#10131c] p-5 text-[#f8fafc] shadow-lg";
  const mutedCls = isDay ? "text-[#475569]" : "text-slate-300";
  const secondaryBtnCls = isDay
    ? "rounded-full border border-[#0f172a]/20 bg-white px-3.5 py-1.5 text-sm font-medium text-[#0f172a] hover:bg-[#f8fafc] focus-visible:outline-2 focus-visible:outline-offset-2"
    : "rounded-full border border-white/20 bg-white/[0.06] px-3.5 py-1.5 text-sm font-medium text-white hover:bg-white/12 focus-visible:outline-2 focus-visible:outline-offset-2";
  const primaryBtnCls = isDay
    ? "rounded-full border border-[#0f172a] bg-[#0f172a] px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-[#1e293b] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2"
    : "rounded-full border border-white bg-white px-3.5 py-1.5 text-sm font-semibold text-[#090b10] hover:bg-slate-200 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2";

  function accept(raw: string) {
    const latest = loadPrdCheckpoint(plan);
    if (latest.context !== draft?.context || latest.parts.length !== index) {
      setDraft(latest);
      throw new Error("Progres sudah berubah. Periksa bagian aktif.");
    }
    const part = readPrdSection(index, extractJson(raw));
    const next: PrdDraftSnapshot = { context: latest.context, parts: [...latest.parts, part] };
    savePrdCheckpoint(plan, next);
    setDraft(next);
    onLocalSave(next);
  }

  return (
    <section aria-label="Pemulihan PRD" className={cardCls}>
      <div aria-live="polite" className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className={`text-xs font-medium ${mutedCls}`}>
            {index}/{PRD_SECTIONS.length} bagian tersimpan (aman saat refresh, ganti model, atau buka ulang sesi)
          </p>
        </div>
        <h2 className="text-base font-semibold">
          {current
            ? `Bagian ${index + 1} dari ${PRD_SECTIONS.length} · ${current.label}`
            : "Semua 6 bagian siap disatukan menjadi PRD lengkap"}
        </h2>

        {/* 6-part visual checklist so active section vs completed sections are unmistakable */}
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {PRD_SECTIONS.map((sec, i) => {
            const done = i < index;
            const active = i === index;
            const pillCls = done
              ? isDay
                ? "border-emerald-300 bg-emerald-50 text-slate-800"
                : "border-emerald-400/35 bg-emerald-500/15 text-slate-200"
              : active
                ? isDay
                  ? "border-[#2563eb] bg-blue-50 font-semibold text-slate-700"
                  : "border-sky-400/50 bg-sky-500/20 font-semibold text-slate-100"
                : isDay
                  ? "border-[#0f172a]/10 bg-[#f8fafc] text-[#64748b]"
                  : "border-white/10 bg-white/[0.03] text-slate-400";
            return (
              <span
                key={sec.id}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] ${pillCls}`}
              >
                <span>{done ? "OK" : active ? "Aktif" : `${i + 1}`}</span>
                <span>·</span>
                <span>{sec.label}</span>
              </span>
            );
          })}
        </div>

        {showResetNotice && (
          <p
            className={`rounded-xl border px-3 py-2 text-xs ${
              isDay
                ? "border-amber-300 bg-amber-50 text-slate-900"
                : "border-amber-400/35 bg-amber-500/12 text-slate-200"
            }`}
          >
            Progres bagian PRD sebelumnya direset karena ide, Brief, atau jawaban Discovery berubah. Mulai lagi dari bagian 1 agar PRD tetap konsisten.
          </p>
        )}
      </div>

      {current && (
        <SectionEditor
          key={JSON.stringify([draft.context, index, draft.raw])}
          index={index}
          original={draft.raw}
          isDay={isDay}
          mutedCls={mutedCls}
          primaryBtnCls={primaryBtnCls}
          secondaryBtnCls={secondaryBtnCls}
          onAccept={accept}
          onCopyPrompt={async () => {
            const { buildPrdSectionPrompt } = await import("../../lib/plan-engine/prompts");
            const messages = buildPrdSectionPrompt(
              { ...plan, projectName: plan.title === "Sesi baru" ? "" : plan.title },
              plan,
              index,
              readPrdPrefix(draft.parts),
              outputLimit || 4096
            );
            await navigator.clipboard.writeText(messages.map((message) => message.content).join("\n\n"));
          }}
        />
      )}

      <button type="button" className={secondaryBtnCls + " justify-self-start"} onClick={onResume}>
        {index >= PRD_SECTIONS.length ? "Satukan & simpan PRD lengkap" : `Lanjutkan planning dengan AI (dari bagian ${index + 1})`}
      </button>
    </section>
  );
}

function SectionEditor({
  index,
  original,
  isDay,
  mutedCls,
  primaryBtnCls,
  secondaryBtnCls,
  onAccept,
  onCopyPrompt
}: {
  index: number;
  original?: string;
  isDay: boolean;
  mutedCls: string;
  primaryBtnCls: string;
  secondaryBtnCls: string;
  onAccept: (raw: string) => void;
  onCopyPrompt: () => Promise<void>;
}) {
  const [raw, setRaw] = useState(original || "");
  const [error, setError] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const section = PRD_SECTIONS[index];

  const textareaCls = isDay
    ? "mt-1 w-full rounded-xl border border-[#0f172a]/25 bg-[#f8fafc] p-3 font-mono text-sm leading-relaxed text-[#0f172a] placeholder:text-[#64748b] caret-[#0f172a] focus:border-[#2563eb] focus:bg-white focus-visible:outline-2 focus-visible:outline-offset-2"
    : "mt-1 w-full rounded-xl border border-white/25 bg-[#070910] p-3 font-mono text-sm leading-relaxed text-[#f8fafc] placeholder:text-slate-400 caret-white focus:border-sky-400 focus-visible:outline-2 focus-visible:outline-offset-2";

  const errorCls = isDay
    ? "rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-sm font-medium text-slate-800"
    : "rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-sm font-medium text-slate-200";

  function downloadOriginal() {
    const link = document.createElement("a");
    const url = URL.createObjectURL(new Blob([original || ""], { type: "text/plain" }));
    link.href = url;
    link.download = "prd-" + section.id + ".txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function validate() {
    try {
      onAccept(raw);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <>
      <label className="grid gap-1 text-sm">
        <span className="font-medium">
          JSON untuk Bagian {index + 1} · {section.label}
        </span>
        <span className={`text-xs ${mutedCls}`}>Kolom wajib: {section.fields.join(", ")}</span>
        <textarea
          rows={7}
          spellCheck={false}
          value={raw}
          placeholder={`Tempel JSON bagian ${index + 1} (${section.label}) di sini untuk melanjutkan tanpa memanggil AI.`}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "prd-recovery-error" : undefined}
          onChange={(event) => {
            setRaw(event.target.value);
            setError("");
          }}
          className={textareaCls}
        />
      </label>
      {error && (
        <p id="prd-recovery-error" role="alert" className={errorCls}>
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={!raw.trim()} onClick={validate} className={primaryBtnCls}>
          Validasi dan simpan lokal
        </button>
        <button
          type="button"
          className={secondaryBtnCls}
          onClick={async () => {
            try {
              await onCopyPrompt();
              setCopyStatus(
                `Prompt bagian ${index + 1} (${section.label}) disalin. Tempel di chat AI, lalu tempel jawaban JSON-nya di kolom ini.`
              );
            } catch {
              setCopyStatus("Prompt gagal disalin. Periksa izin clipboard browser.");
            }
          }}
        >
          Salin prompt bagian ini
        </button>
        {original && (
          <button type="button" className={secondaryBtnCls} onClick={downloadOriginal}>
            Unduh respons asli
          </button>
        )}
      </div>
      {copyStatus && (
        <p role="status" className={`text-sm ${mutedCls}`}>
          {copyStatus}
        </p>
      )}
    </>
  );
}
