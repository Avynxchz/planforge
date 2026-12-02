"use client";

import { useEffect, useState } from "react";
import type { ActivePlanRecord } from "../types";
import { extractJson } from "../../lib/plan-engine/normalize";
import { PRD_SECTIONS, readPrdPrefix, readPrdSection } from "../../lib/plan-engine/prd-sections";
import { checkpointKey, loadPrdCheckpoint, type PrdCheckpoint } from "./prd-checkpoint";

interface RecoveryProps {
  plan: ActivePlanRecord;
  failed: boolean;
  onResume: () => void;
  onLocalSave: () => void;
}

const button = "rounded-full border border-[var(--pf-border-strong)] px-3.5 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2";

export function PrdRecovery({ plan, failed, onResume, onLocalSave }: RecoveryProps) {
  const [draft, setDraft] = useState<PrdCheckpoint | null>(null);
  useEffect(() => { setDraft(loadPrdCheckpoint(plan)); }, [plan]);
  if (!draft || (!failed && !draft.parts.length && draft.raw === undefined)) return null;

  const index = draft.parts.length;
  const current = PRD_SECTIONS[index];
  function accept(raw: string) {
    const latest = loadPrdCheckpoint(plan);
    if (latest.context !== draft?.context || latest.parts.length !== index) {
      setDraft(latest);
      throw new Error("Progres sudah berubah. Periksa bagian aktif.");
    }
    const part = readPrdSection(index, extractJson(raw));
    const next = { context: latest.context, parts: [...latest.parts, part] };
    sessionStorage.setItem(checkpointKey(plan), JSON.stringify(next));
    setDraft(next);
    onLocalSave();
  }

  return <section aria-label="Pemulihan PRD" className="mb-4 grid gap-3 rounded-2xl border border-[var(--pf-border)] bg-[var(--pf-surface-elevated)] p-5 text-[var(--pf-text)]">
    <div aria-live="polite">
      <p className="text-xs font-medium text-[var(--pf-text-muted)]">{index}/{PRD_SECTIONS.length} bagian tersimpan di tab ini</p>
      <h2 className="mt-1 text-base font-semibold">{current
        ? `Bagian ${index + 1} dari ${PRD_SECTIONS.length} · ${current.label}`
        : "Semua bagian siap disatukan"}</h2>
    </div>
    {current && <SectionEditor key={JSON.stringify([draft.context, index, draft.raw])}
      index={index} original={draft.raw} onAccept={accept}
      onCopyPrompt={async () => {
        const { buildPrdSectionPrompt } = await import("../../lib/plan-engine/prompts");
        const messages = buildPrdSectionPrompt(
          { ...plan, projectName: plan.title }, plan, index, readPrdPrefix(draft.parts), 4096
        );
        await navigator.clipboard.writeText(messages.map(message => message.content).join("\n\n"));
      }} />}
    <button type="button" className={button + " justify-self-start"} onClick={onResume}>Lanjutkan planning dengan AI</button>
  </section>;
}

function SectionEditor({ index, original, onAccept, onCopyPrompt }: {
  index: number;
  original?: string;
  onAccept: (raw: string) => void;
  onCopyPrompt: () => Promise<void>;
}) {
  const [raw, setRaw] = useState(original || "");
  const [error, setError] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const section = PRD_SECTIONS[index];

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

  return <>
    <label className="grid gap-1 text-sm">
      <span>JSON untuk {section.label}</span>
      <span className="text-xs text-[var(--pf-text-muted)]">Kolom wajib: {section.fields.join(", ")}</span>
      <textarea rows={6} spellCheck={false} value={raw}
        placeholder="Tempel JSON bagian ini untuk melanjutkan tanpa memanggil AI."
        aria-invalid={Boolean(error)} aria-describedby={error ? "prd-recovery-error" : undefined}
        onChange={event => { setRaw(event.target.value); setError(""); }}
        className="mt-1 w-full rounded-lg border border-[var(--pf-border-strong)] bg-[var(--pf-surface-elevated)] p-3 font-mono text-sm text-[var(--pf-text)] caret-current focus-visible:outline-2 focus-visible:outline-offset-2" />
    </label>
    {error && <p id="prd-recovery-error" role="alert" className="text-sm font-medium text-[var(--pf-text)]">{error}</p>}
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" disabled={!raw.trim()} onClick={validate}
        className={button + " bg-[var(--pf-accent)] text-[var(--pf-accent-fg)] disabled:opacity-60"}>Validasi dan simpan lokal</button>
      <button type="button" className={button} onClick={async () => {
        try {
          await onCopyPrompt();
          setCopyStatus("Tempel prompt di chat AI, lalu tempel jawaban JSON-nya di sini.");
        } catch {
          setCopyStatus("Prompt gagal disalin. Periksa izin clipboard browser.");
        }
      }}>Salin prompt bagian ini</button>
      {original && <button type="button" className={button} onClick={downloadOriginal}>Unduh respons asli</button>}
    </div>
    {copyStatus && <p role="status" className="text-sm text-[var(--pf-text-muted)]">{copyStatus}</p>}
  </>;
}
