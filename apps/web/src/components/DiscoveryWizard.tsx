"use client";

import { memo, useState } from "react";
import { ArrowRight } from "lucide-react";
import type { BriefDoc } from "@/lib/plan-engine/schema";
import type { StudioSurfaceTone } from "./workspace/WorkspaceHeader";

interface DiscoveryWizardProps {
  brief: BriefDoc;
  surfaceTone?: StudioSurfaceTone;
  onSubmit: (answers: Array<{ question_id: string; answer: string }>) => void;
  onSkipAll: () => void;
}

export const DiscoveryWizard = memo(function DiscoveryWizard({
  brief,
  surfaceTone = "night",
  onSubmit,
  onSkipAll
}: DiscoveryWizardProps) {
  const isDay = surfaceTone === "day";
  const cardCls = isDay ? "pf-kiln-card-day" : "pf-kiln-card-night";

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

  const inputCls = isDay
    ? "rounded-xl border border-[#0f172a]/[0.11] bg-white text-[#0f172a] placeholder-[#94a3b8] outline-none focus:border-[#2563eb] disabled:opacity-50"
    : "rounded-xl border border-white/12 bg-[#080a0f] text-white placeholder-slate-500 outline-none focus:border-white/30 disabled:opacity-50";

  return (
    <div className={`${cardCls} rounded-[22px] p-5 sm:p-6`}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-[220px] flex-1">
          <span
            className={`font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] ${
              isDay ? "text-[#2563eb]" : "text-emerald-300"
            }`}
          >
            Discovery Brief
          </span>
          <h2
            className={`font-display mt-1 text-xl font-bold tracking-[-0.02em] ${
              isDay ? "text-[#0f172a]" : "text-white"
            }`}
          >
            {questions.length} pertanyaan cepat sebelum PRD
          </h2>
          <p className={`mt-1 text-xs ${isDay ? "text-[#475569]" : "text-slate-400"}`}>
            Untuk <strong className={isDay ? "text-[#0f172a]" : "text-white"}>{brief.project_name}</strong>
            {brief.one_liner ? ` — ${brief.one_liner}` : ""}. Jawabanmu jadi sumber kebenaran utama PRD.
          </p>
        </div>
        <span
          className={`rounded-full border px-3 py-1 font-mono text-xs font-semibold ${
            isDay
              ? "border-blue-200 bg-blue-50 text-[#1d4ed8]"
              : "border-white/15 bg-white/[0.06] text-white"
          }`}
        >
          {answeredCount}/{questions.length} terjawab
        </span>
      </div>

      <div
        className={`mb-5 h-1.5 w-full overflow-hidden rounded-full ${
          isDay ? "bg-[#e2e8f0]" : "bg-white/10"
        }`}
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            isDay
              ? "bg-gradient-to-r from-[#2563eb] to-emerald-500"
              : "bg-gradient-to-r from-sky-400 to-emerald-400"
          }`}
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
              className={`rounded-2xl border p-4 transition ${
                isDay
                  ? "border-[#0f172a]/[0.08] bg-[#f8fafc]"
                  : "border-white/[0.08] bg-white/[0.025]"
              } ${isSkip ? "opacity-45" : ""}`}
            >
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`font-mono text-[11px] font-semibold ${
                      isDay ? "text-[#64748b]" : "text-slate-500"
                    }`}
                  >
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-medium ${
                      isDay
                        ? "border-blue-200 bg-blue-50 text-[#1d4ed8]"
                        : "border-sky-400/25 bg-sky-500/12 text-sky-300"
                    }`}
                  >
                    {q.slot || "Klarifikasi AI"}
                  </span>
                  <span className={`text-[11px] ${isDay ? "text-[#64748b]" : "text-slate-500"}`}>
                    {q.type === "text" || !q.options.length
                      ? "Jawaban singkat"
                      : isMulti
                        ? "Pilih beberapa"
                        : "Pilih satu"}
                  </span>
                </div>

                <label
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] ${
                    isDay
                      ? "border-[#0f172a]/[0.09] bg-white text-[#475569]"
                      : "border-white/10 bg-white/[0.04] text-slate-400"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isSkip}
                    style={{ colorScheme: isDay ? "light" : "dark" }}
                    onChange={(e) => setSkipped((prev) => ({ ...prev, [q.id]: e.target.checked }))}
                    className={`h-3 w-3 ${isDay ? "accent-[#2563eb]" : "accent-emerald-400"}`}
                  />
                  <span>Lewati</span>
                </label>
              </div>

              <p className={`mb-3 text-sm font-semibold ${isDay ? "text-[#0f172a]" : "text-white"}`}>
                {q.question}
              </p>
              {q.why && (
                <p className={`-mt-1.5 mb-3 text-xs ${isDay ? "text-[#64748b]" : "text-slate-500"}`}>
                  Alasan ditanya: {q.why}
                </p>
              )}

              {q.type === "text" || !q.options.length ? (
                <input
                  type="text"
                  disabled={isSkip}
                  value={textVal[q.id] || ""}
                  onChange={(e) => setTextVal((prev) => ({ ...prev, [q.id]: e.target.value }))}
                  placeholder="Tulis jawaban singkatmu di sini..."
                  className={`w-full px-3.5 py-2.5 text-sm ${inputCls}`}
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
                              ? isDay
                                ? "border-[#2563eb] bg-blue-50/75 text-[#0f172a]"
                                : "border-emerald-400/45 bg-emerald-500/12 text-white"
                              : isDay
                                ? "border-[#0f172a]/[0.09] bg-white text-[#334155] hover:border-[#0f172a]/20"
                                : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/20 hover:text-white"
                          }`}
                        >
                          <span
                            className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center border ${
                              isMulti ? "rounded" : "rounded-full"
                            } ${
                              active
                                ? isDay
                                  ? "border-[#2563eb] bg-[#2563eb]"
                                  : "border-emerald-400 bg-emerald-400"
                                : isDay
                                  ? "border-[#cbd5e1]"
                                  : "border-white/30"
                            }`}
                          >
                            {active && (
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  isDay ? "bg-white" : "bg-[#090b10]"
                                }`}
                              />
                            )}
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
                      className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                        curSel.includes("__other__")
                          ? isDay
                            ? "border-[#2563eb] bg-blue-50 text-[#1d4ed8]"
                            : "border-emerald-400/45 bg-emerald-500/12 text-white"
                          : isDay
                            ? "border-[#0f172a]/[0.09] bg-white text-[#475569]"
                            : "border-white/10 bg-white/[0.03] text-slate-400"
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
                      className={`flex-1 px-3 py-2 text-xs ${inputCls}`}
                    />
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      <div
        className={`mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4 ${
          isDay ? "border-[#0f172a]/[0.08]" : "border-white/10"
        }`}
      >
        <button
          type="button"
          onClick={onSkipAll}
          className={`rounded-full px-3.5 py-2 text-xs font-medium transition ${
            isDay
              ? "text-[#475569] hover:bg-[#f1f5f9] hover:text-[#0f172a]"
              : "text-slate-400 hover:bg-white/8 hover:text-white"
          }`}
        >
          Lewati semua — pakai asumsi terbaik AI
        </button>
        <button
          type="button"
          onClick={() => onSubmit(answers)}
          className={`inline-flex h-9 items-center gap-2 rounded-full px-4 text-xs font-semibold transition ${
            isDay ? "bg-[#0f172a] text-white hover:bg-[#1e293b]" : "bg-white text-[#090b10] hover:bg-slate-100"
          }`}
        >
          <span>Kirim jawaban &amp; lanjut PRD</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
});
