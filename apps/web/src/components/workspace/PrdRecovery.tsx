"use client";

import { useEffect, useState } from "react";
import type { ActivePlanRecord } from "../types";
import { extractJson } from "../../lib/plan-engine/normalize";
import { PRD_SECTIONS, readPrdSection } from "../../lib/plan-engine/prd-sections";
import { checkpointKey, loadPrdCheckpoint } from "./prd-checkpoint";

export function PrdRecovery({ plan, onResume }: { plan: ActivePlanRecord; onResume: () => void }) {
  const [raw, setRaw] = useState("");
  const [original, setOriginal] = useState("");
  const [index, setIndex] = useState(-1);
  const [error, setError] = useState("");
  useEffect(() => {
    const draft = loadPrdCheckpoint(plan);
    setIndex(draft.parts.length || draft.raw ? draft.parts.length : -1);
    setRaw(draft.raw || "");
    setOriginal(draft.raw || "");
    setError("");
  }, [plan]);
  if (index < 0) return null;

  function accept() {
    try {
      const draft = loadPrdCheckpoint(plan);
      if (index !== draft.parts.length) throw new Error("Checkpoint sudah berubah.");
      draft.parts.push(readPrdSection(index, extractJson(raw)));
      delete draft.raw;
      sessionStorage.setItem(checkpointKey(plan), JSON.stringify(draft));
      setOriginal("");
      setIndex(draft.parts.length);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return <section className="mb-4 grid gap-2 rounded-xl border border-current/15 p-4">
    <strong>Progres PRD · {index}/{PRD_SECTIONS.length} bagian tersimpan di tab ini</strong>
    {original && <>
      <label>Periksa atau perbaiki JSON bagian {PRD_SECTIONS[index]?.label}
        <span className="block text-sm">Kolom wajib di objek JSON ini: {PRD_SECTIONS[index]?.fields.join(", ")}.</span>
        <textarea className="block w-full rounded border p-2 font-mono text-xs text-slate-900" rows={5} value={raw} onChange={e => setRaw(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-4"><button type="button" onClick={() => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([original], { type: "text/plain" }));
        a.download = "prd-" + PRD_SECTIONS[index].id + ".txt";
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }}>Unduh respons asli</button>
      <button type="button" onClick={accept}>Validasi dan simpan lokal</button></div>
      {error && <p role="alert">{error}</p>}
    </>}
    <button type="button" className="justify-self-start underline" onClick={onResume}>{original ? "Coba ulang bagian ini" : "Lanjutkan PRD"}</button>
  </section>;
}
