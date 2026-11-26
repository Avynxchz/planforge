"use client";

import { useState } from "react";
import { ArrowRight } from "lucide-react";
import type { BriefDoc } from "@/lib/plan-engine/schema";

interface DiscoveryWizardProps {
  brief: BriefDoc;
  onSubmit: (answers: Array<{ question_id: string; answer: string }>) => void;
  onSkipAll: () => void;
}

export function DiscoveryWizard({ brief, onSubmit, onSkipAll }: DiscoveryWizardProps) {
  const questions = [...(brief.questions || []), ...(brief.ai_questions || [])];
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [textVal, setTextVal] = useState<Record<string, string>>({});
  const [otherVal, setOtherVal] = useState<Record<string, string>>({});
  const [skipped, setSkipped] = useState<Record<string, boolean>>({});

  function buildAnswers() {
    return questions.map((q) => {
      if (skipped[q.id]) return { question_id: q.id, answer: "" };
      if (q.type === "text" || !q.options.length) {
        return { question_id: q.id, answer: (textVal[q.id] || "").trim() };
      }
      const chosen = selected[q.id] || [];
      const cleaned = chosen.filter((v) => v !== "__other__");
      if (chosen.includes("__other__") && (otherVal[q.id] || "").trim()) {
        cleaned.push(otherVal[q.id].trim());
      }
      return { question_id: q.id, answer: cleaned.join("; ") };
    });
  }

  const answers = buildAnswers();
  const answeredCount = answers.filter((a) => a.answer).length;
  const pct = questions.length ? Math.round((answeredCount / questions.length) * 100) : 0;

  function toggleOption(qid: string, opt: string, multi: boolean) {
    setSelected((prev) => {
      const cur = prev[qid] || [];
      if (!multi) return { ...prev, [qid]: [opt] };
      return {
        ...prev,
        [qid]: cur.includes(opt) ? cur.filter((x) => x !== opt) : [...cur, opt]
      };
    });
  }

  return (
    <div className="glass-panel rounded-2xl p-6">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-[220px] flex-1">
          <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--accent)]">
            Discovery Brief
          </span>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-white">
            {questions.length} pertanyaan cepat sebelum PRD
          </h2>
          <p className="mt-1 text-xs text-[#a5a8b8]">
            Untuk <strong className="text-white">{brief.project_name}</strong>
            {brief.one_liner ? ` — ${brief.one_liner}` : ""}. Jawabanmu jadi sumber kebenaran utama PRD.
          </p>
        </div>
        <span className="rounded-full border border-white/15 bg-white/[0.07] px-3 py-1 font-mono text-xs font-medium text-white">
          {answeredCount}/{questions.length} terjawab
        </span>
      </div>

      <div className="mb-5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full bg-gradient-to-r from-[var(--accent)] to-[var(--teal)] transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="space-y-3">
        {questions.map((q, idx) => {
          const isSkip = Boolean(skipped[q.id]);
          const isMulti = q.type === "multi";
          const curSel = selected[q.id] || [];
          return (
            <div
              key={q.id}
              className={`rounded-2xl border border-white/10 bg-white/[0.03] p-4 transition ${
                isSkip ? "opacity-45" : ""
              }`}
            >
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px] font-semibold text-[#6e7285]">
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  <span className="rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-0.5 font-mono text-[10.5px] text-[var(--accent)]">
                    {q.slot || "Klarifikasi AI"}
                  </span>
                  <span className="text-[11px] text-[#6e7285]">
                    {q.type === "text" || !q.options.length
                      ? "Jawaban singkat"
                      : isMulti
                        ? "Pilih beberapa"
                        : "Pilih satu"}
                  </span>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] text-[#a5a8b8] hover:border-white/20">
                  <input
                    type="checkbox"
                    checked={isSkip}
                    onChange={(e) => setSkipped((prev) => ({ ...prev, [q.id]: e.target.checked }))}
                    className="h-3 w-3 accent-[var(--accent)]"
                  />
                  <span>Lewati</span>
                </label>
              </div>

              <p className="mb-3 text-sm font-medium text-white">{q.question}</p>
              {q.why && <p className="-mt-1.5 mb-3 text-xs text-[#6e7285]">Alasan ditanya: {q.why}</p>}

              {q.type === "text" || !q.options.length ? (
                <input
                  type="text"
                  disabled={isSkip}
                  value={textVal[q.id] || ""}
                  onChange={(e) => setTextVal((prev) => ({ ...prev, [q.id]: e.target.value }))}
                  placeholder="Tulis jawaban singkatmu di sini..."
                  className="w-full rounded-xl border border-white/12 bg-[#0a0b11]/85 px-3.5 py-2.5 text-sm text-white outline-none focus:border-white/30 disabled:opacity-50"
                />
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {q.options.map((opt) => {
                      const active = curSel.includes(opt);
                      return (
                        <button
                          key={opt}
                          type="button"
                          disabled={isSkip}
                          onClick={() => toggleOption(q.id, opt, isMulti)}
                          className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left text-[13px] transition disabled:opacity-50 ${
                            active
                              ? "border-[var(--accent-border)] bg-[var(--accent-soft)] text-white"
                              : "border-white/10 bg-white/[0.03] text-[#a5a8b8] hover:border-white/20 hover:bg-white/[0.06] hover:text-white"
                          }`}
                        >
                          <span
                            className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center border ${
                              isMulti ? "rounded" : "rounded-full"
                            } ${active ? "border-[var(--accent)] bg-[var(--accent)]" : "border-white/30"}`}
                          >
                            {active && <span className="h-1.5 w-1.5 rounded-full bg-[#0e0f15]" />}
                          </span>
                          <span>{opt}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                    <button
                      type="button"
                      disabled={isSkip}
                      onClick={() => toggleOption(q.id, "__other__", isMulti)}
                      className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs transition ${
                        curSel.includes("__other__")
                          ? "border-[var(--accent-border)] bg-[var(--accent-soft)] text-white"
                          : "border-white/10 bg-white/[0.03] text-[#a5a8b8]"
                      }`}
                    >
                      <span>Lainnya</span>
                    </button>
                    <input
                      type="text"
                      disabled={isSkip}
                      value={otherVal[q.id] || ""}
                      onChange={(e) => {
                        const v = e.target.value;
                        setOtherVal((prev) => ({ ...prev, [q.id]: v }));
                        if (v.trim() && !curSel.includes("__other__")) {
                          toggleOption(q.id, "__other__", isMulti);
                        }
                      }}
                      placeholder="Tulis opsi sendiri..."
                      className="flex-1 rounded-xl border border-white/12 bg-[#0a0b11]/85 px-3 py-2 text-xs text-white outline-none focus:border-white/30 disabled:opacity-50"
                    />
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
        <button
          type="button"
          onClick={onSkipAll}
          className="rounded-xl px-3.5 py-2 text-xs text-[#a5a8b8] transition hover:bg-white/8 hover:text-white"
        >
          Lewati semua — pakai asumsi terbaik AI
        </button>
        <button
          type="button"
          onClick={() => onSubmit(answers)}
          className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-[#0e0f15] transition hover:bg-[#e3e6f2]"
        >
          <span>Kirim jawaban &amp; lanjut PRD</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
