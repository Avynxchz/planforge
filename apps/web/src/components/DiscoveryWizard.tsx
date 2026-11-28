"use client";

import { memo, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, FastForward } from "lucide-react";
import type { BriefDoc } from "@/lib/plan-engine/schema";
import type { StudioSurfaceTone } from "./workspace/WorkspaceHeader";

interface DiscoveryWizardProps {
  brief: BriefDoc;
  surfaceTone?: StudioSurfaceTone;
  onSubmit: (answers: Array<{ question_id: string; answer: string }>) => void;
  onSkipAll: () => void;
}

const OPTION_KEYS = ["A", "B", "C", "D", "E", "F"];

export const DiscoveryWizard = memo(function DiscoveryWizard({
  brief,
  surfaceTone = "night",
  onSubmit,
  onSkipAll
}: DiscoveryWizardProps) {
  const isDay = surfaceTone === "day";
  const cardCls = isDay ? "pf-kiln-card-day" : "pf-kiln-card-night";

  const questions = [...(brief.questions || []), ...(brief.ai_questions || [])];
  const [stepIdx, setStepIdx] = useState(0);
  const [slideDir, setSlideDir] = useState<"next" | "prev">("next");
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [textVal, setTextVal] = useState<Record<string, string>>({});
  const [otherVal, setOtherVal] = useState<Record<string, string>>({});
  const [skipped, setSkipped] = useState<Record<string, boolean>>({});
  const autoAdvanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (autoAdvanceTimerRef.current) clearTimeout(autoAdvanceTimerRef.current);
    };
  }, []);

  const safeIdx = Math.min(stepIdx, Math.max(0, questions.length - 1));
  const currentQ = questions[safeIdx];
  const isLastStep = safeIdx >= questions.length - 1;

  function goToStep(nextIdx: number) {
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    const clamped = Math.max(0, Math.min(questions.length - 1, nextIdx));
    if (clamped === safeIdx) return;
    setSlideDir(clamped > safeIdx ? "next" : "prev");
    setStepIdx(clamped);
  }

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
  const answeredMap = new Map(answers.map((a) => [a.question_id, Boolean(a.answer)]));
  const answeredCount = answers.filter((a) => a.answer).length;
  const pct = questions.length
    ? Math.round(((safeIdx + 1) / questions.length) * 100)
    : 0;

  function toggleOption(qid: string, opt: string, multi: boolean) {
    setSkipped((prev) => (prev[qid] ? { ...prev, [qid]: false } : prev));
    setSelected((prev) => {
      const cur = prev[qid] || [];
      if (!multi) return { ...prev, [qid]: [opt] };
      return {
        ...prev,
        [qid]: cur.includes(opt) ? cur.filter((x) => x !== opt) : [...cur, opt]
      };
    });

    // Claude-style smooth auto-advance on single-choice selection (except "Lainnya")
    if (!multi && opt !== "__other__" && safeIdx < questions.length - 1) {
      if (autoAdvanceTimerRef.current) clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = setTimeout(() => {
        autoAdvanceTimerRef.current = null;
        setSlideDir("next");
        setStepIdx((cur) => Math.min(questions.length - 1, cur + 1));
      }, 220);
    }
  }

  function handleSkipCurrent() {
    if (!currentQ) return;
    setSkipped((prev) => ({ ...prev, [currentQ.id]: true }));
    if (!isLastStep) {
      goToStep(safeIdx + 1);
    }
  }

  const inputCls = isDay
    ? "rounded-xl border border-[#0f172a]/[0.14] bg-white text-[#0f172a] placeholder-[#64748b] outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-blue-500/15 disabled:opacity-50"
    : "rounded-xl border border-white/15 bg-[#090c14] text-white placeholder-slate-400 outline-none focus:border-emerald-400/50 disabled:opacity-50";

  if (!currentQ) {
    return null;
  }

  const isSkip = Boolean(skipped[currentQ.id]);
  const isMulti = currentQ.type === "multi";
  const curSel = selected[currentQ.id] || [];

  return (
    <div className={`${cardCls} mx-auto max-w-3xl rounded-[24px] p-5 sm:p-6`}>
      {/* Compact Header + Progress Counter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`font-mono text-[10.5px] font-bold uppercase tracking-[0.14em] ${
                isDay ? "text-[#2563eb]" : "text-emerald-300"
              }`}
            >
              Discovery · {safeIdx + 1}/{questions.length}
            </span>
            <span
              className={`truncate rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                isDay
                  ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#334155]"
                  : "border-white/12 bg-white/[0.04] text-slate-300"
              }`}
            >
              {brief.project_name}
            </span>
          </div>
          <h2
            className={`font-display mt-1 text-lg font-bold tracking-[-0.02em] ${
              isDay ? "text-[#0f172a]" : "text-white"
            }`}
          >
            {questions.length} klarifikasi cepat sebelum PRD
          </h2>
        </div>

        <span
          className={`shrink-0 rounded-full border px-3 py-1 font-mono text-[11px] font-semibold ${
            isDay
              ? "border-blue-200 bg-blue-50 text-[#1d4ed8]"
              : "border-emerald-400/25 bg-emerald-500/12 text-emerald-300"
          }`}
        >
          {answeredCount}/{questions.length} terjawab
        </span>
      </div>

      {/* Clickable Stepper Pills (01..05) + Thin Progress Track */}
      <div className="mt-4 flex items-center gap-2">
        {questions.map((q, idx) => {
          const isCurrent = idx === safeIdx;
          const isAnswered = Boolean(answeredMap.get(q.id));
          const isStepSkipped = Boolean(skipped[q.id]);
          return (
            <button
              key={q.id}
              type="button"
              onClick={() => goToStep(idx)}
              title={`Pertanyaan ${idx + 1}: ${q.slot || q.question}`}
              className={`flex h-7 flex-1 items-center justify-center gap-1.5 rounded-full border font-mono text-[10.5px] font-semibold transition ${
                isCurrent
                  ? isDay
                    ? "border-[#2563eb] bg-[#2563eb] text-white shadow-sm"
                    : "border-white bg-white text-[#090b10]"
                  : isAnswered
                    ? isDay
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:border-emerald-300"
                      : "border-emerald-400/30 bg-emerald-500/12 text-emerald-300 hover:border-emerald-400/50"
                    : isStepSkipped
                      ? isDay
                        ? "border-dashed border-[#cbd5e1] bg-[#f8fafc] text-[#94a3b8]"
                        : "border-dashed border-white/15 bg-white/[0.02] text-slate-500"
                      : isDay
                        ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#475569] hover:border-[#0f172a]/20"
                        : "border-white/10 bg-white/[0.03] text-slate-400 hover:border-white/25 hover:text-white"
              }`}
            >
              {isAnswered && !isCurrent ? (
                <Check className="h-3 w-3" />
              ) : (
                <span>{String(idx + 1).padStart(2, "0")}</span>
              )}
            </button>
          );
        })}
      </div>

      <div
        className={`mt-2.5 h-1 w-full overflow-hidden rounded-full ${
          isDay ? "bg-[#e2e8f0]" : "bg-white/10"
        }`}
      >
        <div
          className={`h-full rounded-full transition-[width] duration-300 ${
            isDay ? "bg-[#2563eb]" : "bg-emerald-400"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* High-Contrast Sliding Single-Question Stage (Claude-style) */}
      <div className="mt-4 overflow-hidden">
        <div
          key={currentQ.id}
          className={`${
            slideDir === "next" ? "pf-slide-next" : "pf-slide-prev"
          } rounded-2xl border p-5 ${
            isDay
              ? "border-[#0f172a]/[0.12] bg-[#f1f5f9]/95"
              : "border-white/[0.14] bg-[#141824]"
          } ${isSkip ? "opacity-75" : ""}`}
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${
                  isDay
                    ? "border-blue-200 bg-white text-[#1d4ed8]"
                    : "border-emerald-400/30 bg-emerald-500/12 text-emerald-300"
                }`}
              >
                {currentQ.slot || `Topik ${safeIdx + 1}`}
              </span>
              <span
                className={`font-mono text-[10.5px] font-medium ${
                  isDay ? "text-[#475569]" : "text-slate-300"
                }`}
              >
                {currentQ.type === "text" || !currentQ.options.length
                  ? "Jawaban singkat"
                  : isMulti
                    ? "Bisa pilih lebih dari satu"
                    : "Pilih satu — otomatis lanjut"}
              </span>
            </div>

            <button
              type="button"
              onClick={handleSkipCurrent}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                isSkip
                  ? isDay
                    ? "border-amber-300 bg-amber-50 text-amber-800"
                    : "border-amber-400/35 bg-amber-500/12 text-amber-200"
                  : isDay
                    ? "border-[#0f172a]/[0.11] bg-white text-[#475569] hover:text-[#0f172a]"
                    : "border-white/12 bg-white/[0.05] text-slate-300 hover:text-white"
              }`}
            >
              <FastForward className="h-3 w-3" />
              <span>{isSkip ? "Dilewati" : "Lewati soal ini"}</span>
            </button>
          </div>

          <p
            className={`text-[15.5px] font-bold leading-snug tracking-[-0.01em] ${
              isDay ? "text-[#0f172a]" : "text-white"
            }`}
          >
            {currentQ.question}
          </p>

          {currentQ.why && (
            <p
              className={`mt-1.5 text-xs leading-relaxed ${
                isDay ? "text-[#334155]" : "text-slate-300"
              }`}
            >
              {currentQ.why}
            </p>
          )}

          <div className="mt-4">
            {currentQ.type === "text" || !currentQ.options.length ? (
              <input
                type="text"
                autoFocus
                disabled={isSkip}
                value={textVal[currentQ.id] || ""}
                onChange={(e) => {
                  const val = e.target.value;
                  setTextVal((prev) => ({ ...prev, [currentQ.id]: val }));
                  if (isSkip && val.trim()) {
                    setSkipped((prev) => ({ ...prev, [currentQ.id]: false }));
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (isLastStep) onSubmit(buildAnswers());
                    else goToStep(safeIdx + 1);
                  }
                }}
                placeholder="Tulis jawaban singkatmu lalu tekan Enter..."
                className={`w-full px-3.5 py-3 text-sm font-medium ${inputCls}`}
              />
            ) : (
              <>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {currentQ.options.map((opt, optIdx) => {
                    const active = curSel.includes(opt) && !isSkip;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => toggleOption(currentQ.id, opt, isMulti)}
                        className={`group flex items-start gap-3 rounded-xl border px-3.5 py-3 text-left text-[13.5px] font-medium leading-snug transition ${
                          active
                            ? isDay
                              ? "border-[#2563eb] bg-blue-50 text-[#0f172a] shadow-[0_0_0_1px_rgba(37,99,235,0.20)]"
                              : "border-emerald-400/70 bg-emerald-500/15 text-white shadow-[0_0_0_1px_rgba(52,211,153,0.22)]"
                            : isDay
                              ? "border-[#0f172a]/[0.12] bg-white text-[#0f172a] hover:border-[#2563eb]/50 hover:bg-blue-50/30"
                              : "border-white/14 bg-[#0b0e16] text-slate-100 hover:border-white/30 hover:bg-[#111624]"
                        }`}
                      >
                        <span
                          className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border font-mono text-[10.5px] font-bold transition ${
                            active
                              ? isDay
                                ? "border-[#2563eb] bg-[#2563eb] text-white"
                                : "border-emerald-400 bg-emerald-400 text-[#052e16]"
                              : isDay
                                ? "border-[#cbd5e1] bg-[#f8fafc] text-[#475569] group-hover:border-[#2563eb]/40"
                                : "border-white/18 bg-white/[0.05] text-slate-300"
                          }`}
                        >
                          {active ? (
                            <Check className="h-3 w-3" />
                          ) : (
                            OPTION_KEYS[optIdx] || optIdx + 1
                          )}
                        </span>
                        <span className="flex-1">{opt}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center">
                  <button
                    type="button"
                    onClick={() => toggleOption(currentQ.id, "__other__", isMulti)}
                    className={`inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
                      curSel.includes("__other__") && !isSkip
                        ? isDay
                          ? "border-[#2563eb] bg-blue-50 text-[#1d4ed8]"
                          : "border-emerald-400/60 bg-emerald-500/15 text-emerald-300"
                        : isDay
                          ? "border-[#0f172a]/[0.12] bg-white text-[#334155] hover:border-[#0f172a]/25"
                          : "border-white/14 bg-[#0b0e16] text-slate-300 hover:border-white/25 hover:text-white"
                    }`}
                  >
                    <span>Lainnya</span>
                  </button>
                  <input
                    type="text"
                    value={otherVal[currentQ.id] || ""}
                    onChange={(e) => {
                      const v = e.target.value;
                      setOtherVal((prev) => ({ ...prev, [currentQ.id]: v }));
                      if (v.trim() && !curSel.includes("__other__")) {
                        toggleOption(currentQ.id, "__other__", isMulti);
                      }
                    }}
                    placeholder="Tulis opsi sendiri..."
                    className={`h-9 flex-1 px-3 text-xs font-medium ${inputCls}`}
                  />
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Slide Navigation Footer (Back / Skip All / Next or Submit) */}
      <div
        className={`mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4 ${
          isDay ? "border-[#0f172a]/[0.08]" : "border-white/10"
        }`}
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={safeIdx === 0}
            onClick={() => goToStep(safeIdx - 1)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition disabled:opacity-35 ${
              isDay
                ? "border-[#0f172a]/[0.11] bg-white text-[#0f172a] hover:bg-[#f8fafc]"
                : "border-white/14 bg-white/[0.05] text-white hover:bg-white/10"
            }`}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Sebelumnya</span>
          </button>

          <button
            type="button"
            onClick={onSkipAll}
            className={`rounded-full px-3 py-2 text-xs font-medium transition ${
              isDay
                ? "text-[#64748b] hover:bg-[#f1f5f9] hover:text-[#0f172a]"
                : "text-slate-400 hover:bg-white/[0.06] hover:text-white"
            }`}
          >
            Lewati semua
          </button>
        </div>

        <div className="flex items-center gap-2">
          {!isLastStep ? (
            <button
              type="button"
              onClick={() => goToStep(safeIdx + 1)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition ${
                isDay
                  ? "bg-[#0f172a] text-white hover:bg-[#1e293b]"
                  : "bg-white text-[#090b10] hover:bg-slate-100"
              }`}
            >
              <span>Lanjut</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onSubmit(answers)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition ${
                isDay
                  ? "bg-[#2563eb] text-white shadow-sm hover:bg-[#1d4ed8]"
                  : "bg-emerald-400 text-[#052e16] hover:bg-emerald-300"
              }`}
            >
              <span>Kirim &amp; Lanjut PRD</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
});
