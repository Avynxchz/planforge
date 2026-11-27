"use client";

import { memo, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Compass,
  HelpCircle,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  Scissors,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  Wrench,
  X
} from "lucide-react";
import type { BriefDoc, HealthIssue, HealthReport } from "@/lib/plan-engine/schema";
import type { StudioSurfaceTone } from "../workspace/WorkspaceHeader";

const CONFIDENCE_STYLE_DARK: Record<string, string> = {
  high: "border-emerald-400/30 bg-emerald-500/12 text-emerald-300",
  medium: "border-amber-400/30 bg-amber-500/12 text-amber-300",
  low: "border-rose-400/30 bg-rose-500/12 text-rose-300"
};

const CONFIDENCE_STYLE_DAY: Record<string, string> = {
  high: "border-emerald-200 bg-emerald-50 text-emerald-700",
  medium: "border-amber-200 bg-amber-50 text-amber-700",
  low: "border-rose-200 bg-rose-50 text-rose-700"
};

/**
 * [C1] Brief Studio View — inspired by uberdesigner kiln-workspace/ferro.
 * Asymmetric 2-column editorial bento with 1px hairline dividers, First Win spotlight +
 * 24-tick readiness micro-ruler, inline manual editor (persisted to DB), and Day / Night support.
 */
export const BriefStudioView = memo(function BriefStudioView({
  brief,
  surfaceTone = "night",
  onReopenDiscovery,
  onSaveBrief
}: {
  brief: BriefDoc;
  surfaceTone?: StudioSurfaceTone;
  onReopenDiscovery?: () => void;
  onSaveBrief?: (next: BriefDoc) => void;
}) {
  const isDay = surfaceTone === "day";
  const isNight = surfaceTone === "night";
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<BriefDoc>(brief);

  useEffect(() => {
    setDraft(brief);
    setEditing(false);
  }, [brief]);

  const active = editing ? draft : brief;
  const totalDiscoveryQ = (active.questions?.length || 0) + (active.ai_questions?.length || 0);

  // Genuine brief completeness across 6 real BriefDoc pillars (0 fake numbers)
  const pillars = [
    Boolean(active.one_liner?.trim()),
    Boolean(active.first_win?.trim()),
    active.primary_workflows.length > 0,
    active.assumptions.length > 0,
    active.defaults_chosen.length > 0,
    active.success_signals.length > 0
  ];
  const filledPillars = pillars.filter(Boolean).length;
  const completenessPct = Math.round((filledPillars / pillars.length) * 100);
  const totalTicks = 24;
  const activeTicks = Math.max(1, Math.round((completenessPct / 100) * totalTicks));

  const cardCls = isDay
    ? "pf-kiln-card-day text-[#0f172a]"
    : isNight
      ? "pf-kiln-card-night text-white"
      : "glass-panel text-white";
  const dividerCls = isDay ? "border-[#0f172a]/[0.075]" : "border-white/[0.075]";
  const divideYCls = isDay ? "divide-[#0f172a]/[0.07]" : "divide-white/[0.07]";
  const mutedCls = isDay ? "text-[#475569]" : "text-slate-400";
  const subtleCls = isDay ? "text-[#64748b]" : "text-slate-500";
  const headingCls = isDay ? "text-[#0f172a]" : "text-white";
  const confidenceMap = isDay ? CONFIDENCE_STYLE_DAY : CONFIDENCE_STYLE_DARK;

  const fieldCls = isDay
    ? "w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs text-[#0f172a] placeholder-slate-400 outline-none transition focus:border-[#2563eb] focus:bg-white"
    : "w-full rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs text-slate-100 placeholder-slate-500 outline-none transition focus:border-white/35 focus:bg-white/[0.07]";

  const pillBtnCls = isDay
    ? "border-slate-200 bg-white text-[#334155] hover:border-slate-300 hover:bg-slate-50 hover:text-[#0f172a]"
    : "border-white/14 bg-white/[0.05] text-slate-200 hover:border-white/25 hover:bg-white/[0.11] hover:text-white";

  function handleCommitSave() {
    if (!onSaveBrief) return;
    const cleaned: BriefDoc = {
      ...brief,
      ...draft,
      project_name: draft.project_name.trim() || brief.project_name,
      one_liner: draft.one_liner.trim(),
      audience: draft.audience.trim(),
      first_win: draft.first_win.trim(),
      brief: draft.brief.trim(),
      primary_workflows: draft.primary_workflows.map((s) => s.trim()).filter(Boolean),
      assumptions: draft.assumptions
        .map((a) => ({ ...a, text: a.text.trim(), validate: a.validate.trim() }))
        .filter((a) => a.text),
      defaults_chosen: draft.defaults_chosen
        .map((d) => ({
          question: d.question.trim(),
          decision: d.decision.trim(),
          reason: d.reason.trim()
        }))
        .filter((d) => d.decision || d.question),
      success_signals: draft.success_signals.map((s) => s.trim()).filter(Boolean),
      cut_from_mvp: draft.cut_from_mvp.map((s) => s.trim()).filter(Boolean)
    };
    onSaveBrief(cleaned);
    setEditing(false);
  }

  const summaryStats = [
    { label: "Alur Utama", value: active.primary_workflows.length },
    { label: "Asumsi", value: active.assumptions.length },
    { label: "Keputusan", value: active.defaults_chosen.length },
    { label: "Sinyal MVP", value: active.success_signals.length }
  ];

  return (
    <div className="space-y-4">
      {/* Inline Edit Action Banner when Editing */}
      {editing && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${
            isDay
              ? "border-blue-200 bg-blue-50/90 text-[#0f172a]"
              : "border-white/16 bg-white/[0.06] text-white"
          }`}
        >
          <div className="flex items-center gap-2 text-xs">
            <Pencil className={`h-3.5 w-3.5 ${isDay ? "text-[#2563eb]" : "text-white"}`} />
            <span>
              <strong>Mode Edit Manual</strong> — perubahan akan langsung disimpan ke database dan ikut diekspor ke
              file planning AI (<code className="font-mono">.planforge/</code>).
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setDraft(brief);
                setEditing(false);
              }}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${pillBtnCls}`}
            >
              <X className="h-3.5 w-3.5" />
              <span>Batal</span>
            </button>
            <button
              type="button"
              onClick={handleCommitSave}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                isDay
                  ? "bg-[#2563eb] text-white hover:bg-[#1d4ed8]"
                  : "bg-white text-[#090b10] hover:bg-slate-100"
              }`}
            >
              <Check className="h-3.5 w-3.5" />
              <span>Simpan Perubahan</span>
            </button>
          </div>
        </div>
      )}

      {/* Top Asymmetric Hero Bento (8/4 split — Kiln Editorial Ratio) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left 8 cols: Executive Identity & Brief */}
        <section className={`flex flex-col justify-between rounded-[22px] p-6 lg:col-span-8 ${cardCls}`}>
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                {active.domain_pack && (
                  <span
                    className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium ${
                      isDay
                        ? "border-blue-200 bg-blue-50 text-[#1d4ed8]"
                        : "border-white/14 bg-white/[0.06] text-slate-200"
                    }`}
                  >
                    domain: {active.domain_pack}
                  </span>
                )}
                {!editing && active.audience && (
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] ${
                      isDay
                        ? "border-slate-200/90 bg-slate-50 text-[#475569]"
                        : "border-white/10 bg-white/[0.03] text-slate-300"
                    }`}
                  >
                    Audiens: {active.audience}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onReopenDiscovery && totalDiscoveryQ > 0 && !editing && (
                  <button
                    type="button"
                    onClick={onReopenDiscovery}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${pillBtnCls}`}
                  >
                    <HelpCircle className={`h-3.5 w-3.5 ${isDay ? "text-[#2563eb]" : "text-slate-300"}`} />
                    <span>Jawab / Ubah Discovery ({totalDiscoveryQ})</span>
                  </button>
                )}

                {onSaveBrief && !editing && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraft(brief);
                      setEditing(true);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${pillBtnCls}`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Edit Brief</span>
                  </button>
                )}
              </div>
            </div>

            {editing ? (
              <div className="mt-4 space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className={`mb-1 block font-mono text-[10px] uppercase tracking-wider ${subtleCls}`}>
                      Nama Proyek
                    </span>
                    <input
                      type="text"
                      value={draft.project_name}
                      onChange={(e) => setDraft({ ...draft, project_name: e.target.value })}
                      className={fieldCls}
                    />
                  </label>
                  <label className="block">
                    <span className={`mb-1 block font-mono text-[10px] uppercase tracking-wider ${subtleCls}`}>
                      Audiens Utama
                    </span>
                    <input
                      type="text"
                      value={draft.audience}
                      onChange={(e) => setDraft({ ...draft, audience: e.target.value })}
                      className={fieldCls}
                    />
                  </label>
                </div>
                <label className="block">
                  <span className={`mb-1 block font-mono text-[10px] uppercase tracking-wider ${subtleCls}`}>
                    One-Liner Produk
                  </span>
                  <input
                    type="text"
                    value={draft.one_liner}
                    onChange={(e) => setDraft({ ...draft, one_liner: e.target.value })}
                    className={fieldCls}
                  />
                </label>
                <label className="block">
                  <span className={`mb-1 block font-mono text-[10px] uppercase tracking-wider ${subtleCls}`}>
                    Ringkasan Brief
                  </span>
                  <textarea
                    rows={3}
                    value={draft.brief}
                    onChange={(e) => setDraft({ ...draft, brief: e.target.value })}
                    className={fieldCls}
                  />
                </label>
              </div>
            ) : (
              <>
                <h2
                  className={`font-display mt-4 text-[22px] font-bold leading-snug tracking-[-0.025em] ${headingCls}`}
                >
                  {active.project_name}
                </h2>
                {active.one_liner && (
                  <p className={`mt-1.5 text-[14px] leading-relaxed ${isDay ? "text-[#334155]" : "text-slate-300"}`}>
                    {active.one_liner}
                  </p>
                )}

                {active.brief && (
                  <p
                    className={`mt-4 border-t pt-4 text-[13px] leading-[1.7] ${dividerCls} ${mutedCls}`}
                  >
                    {active.brief}
                  </p>
                )}
              </>
            )}
          </div>

          {/* Hairline Tabular Stat Strip */}
          <div className={`mt-5 grid grid-cols-2 gap-3 border-t pt-4 sm:grid-cols-4 ${dividerCls}`}>
            {summaryStats.map((st) => (
              <div key={st.label}>
                <span className={`block font-mono text-[10px] uppercase tracking-[0.12em] ${subtleCls}`}>
                  {st.label}
                </span>
                <span className={`mt-0.5 block font-mono text-lg font-semibold tabular-nums ${headingCls}`}>
                  {String(st.value).padStart(2, "0")}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Right 4 cols: First Win Spotlight + Kiln 24-Tick Completeness Gauge */}
        <aside
          className={`relative flex flex-col justify-between overflow-hidden rounded-[22px] p-6 lg:col-span-4 ${cardCls}`}
        >
          {/* Zero-blur pure radial top-right ambient spotlight sheen */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background: isDay
                ? "radial-gradient(circle 160px at 96% 4%, rgba(59,130,246,0.12) 0%, transparent 72%)"
                : "radial-gradient(circle 160px at 96% 4%, rgba(255,255,255,0.08) 0%, transparent 72%)"
            }}
          />

          <div className="relative z-10">
            <div
              className={`inline-flex items-center gap-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] ${
                isDay ? "text-[#2563eb]" : "text-slate-300"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Kemenangan Pertama</span>
            </div>
            {editing ? (
              <textarea
                rows={4}
                value={draft.first_win}
                onChange={(e) => setDraft({ ...draft, first_win: e.target.value })}
                placeholder="Target kemenangan pertama yang terukur..."
                className={`mt-3 ${fieldCls}`}
              />
            ) : (
              <p className={`mt-3 text-[13.5px] leading-relaxed ${isDay ? "text-[#1e293b]" : "text-slate-100"}`}>
                {active.first_win || "Tetapkan target kemenangan pertama yang terukur untuk versi MVP."}
              </p>
            )}
          </div>

          {/* Kiln Signature 24-Tick Completeness Gauge */}
          <div className={`relative z-10 mt-6 border-t pt-4 ${dividerCls}`}>
            <div className="flex items-baseline justify-between">
              <span className={`font-mono text-[10.5px] uppercase tracking-[0.12em] ${subtleCls}`}>
                Kesiapan Brief
              </span>
              <span className={`font-display text-2xl font-bold tabular-nums tracking-tight ${headingCls}`}>
                {completenessPct}%
              </span>
            </div>

            <div
              className="mt-2.5 flex items-end justify-between gap-[3px]"
              role="progressbar"
              aria-valuenow={completenessPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Persentase kelengkapan brief"
            >
              {Array.from({ length: totalTicks }).map((_, idx) => {
                const filled = idx < activeTicks;
                const isMajor = idx % 6 === 0 || idx === totalTicks - 1;
                return (
                  <span
                    key={idx}
                    className={`w-[2px] rounded-full transition-colors ${
                      isMajor ? "h-4" : "h-2.5"
                    } ${
                      filled
                        ? isDay
                          ? "bg-[#2563eb]"
                          : "bg-white"
                        : isDay
                          ? "bg-slate-200"
                          : "bg-white/15"
                    }`}
                  />
                );
              })}
            </div>

            <div className={`mt-2.5 flex items-center justify-between font-mono text-[10.5px] ${subtleCls}`}>
              <span>
                {filledPillars}/{pillars.length} pilar terisi
              </span>
              <span>
                {active.user_answers.length > 0
                  ? `${active.user_answers.length} jawaban discovery`
                  : totalDiscoveryQ > 0
                    ? `${totalDiscoveryQ} opsi discovery`
                    : "Brief inti siap"}
              </span>
            </div>
          </div>
        </aside>
      </div>

      {/* Main Asymmetric 2-Column Kiln Bento Grid (7/5 Split with 1px Hairline Rows) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left 7 cols: Primary Workflows + Default Decisions */}
        <div className="space-y-4 lg:col-span-7">
          {(active.primary_workflows.length > 0 || editing) && (
            <section className={`overflow-hidden rounded-[22px] ${cardCls}`}>
              <div className={`flex items-center justify-between border-b px-6 py-4 ${dividerCls}`}>
                <div className={`flex items-center gap-2 text-[13px] font-semibold ${headingCls}`}>
                  <Compass className={`h-4 w-4 ${isDay ? "text-[#2563eb]" : "text-slate-300"}`} />
                  <span>Alur Utama (Primary Workflows)</span>
                </div>
                {editing ? (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({ ...draft, primary_workflows: [...draft.primary_workflows, ""] })
                    }
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${pillBtnCls}`}
                  >
                    <Plus className="h-3 w-3" />
                    <span>Tambah alur</span>
                  </button>
                ) : (
                  <span className={`font-mono text-[11px] tabular-nums ${subtleCls}`}>
                    {active.primary_workflows.length} langkah
                  </span>
                )}
              </div>

              {editing ? (
                <div className="space-y-2.5 p-5">
                  {draft.primary_workflows.map((wf, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className={`w-6 text-center font-mono text-[11px] ${subtleCls}`}>
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <input
                        type="text"
                        value={wf}
                        onChange={(e) => {
                          const next = [...draft.primary_workflows];
                          next[idx] = e.target.value;
                          setDraft({ ...draft, primary_workflows: next });
                        }}
                        placeholder="Deskripsi langkah alur pengguna..."
                        className={fieldCls}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            primary_workflows: draft.primary_workflows.filter((_, i) => i !== idx)
                          })
                        }
                        aria-label="Hapus alur"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <ol className={`divide-y ${divideYCls}`}>
                  {active.primary_workflows.map((wf, idx) => (
                    <li
                      key={idx}
                      className={`flex items-start gap-3.5 px-6 py-3.5 text-[13px] leading-relaxed transition ${
                        isDay ? "hover:bg-slate-50/80" : "hover:bg-white/[0.025]"
                      }`}
                    >
                      <span
                        className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border font-mono text-[10.5px] font-semibold tabular-nums ${
                          isDay
                            ? "border-slate-200 bg-slate-50 text-[#334155]"
                            : "border-white/14 bg-white/[0.05] text-slate-200"
                        }`}
                      >
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <span className={isDay ? "text-[#1e293b]" : "text-slate-200"}>{wf}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          )}

          {(active.defaults_chosen.length > 0 || editing) && (
            <section className={`overflow-hidden rounded-[22px] ${cardCls}`}>
              <div className={`flex items-center justify-between border-b px-6 py-4 ${dividerCls}`}>
                <h3 className={`text-[13px] font-semibold ${headingCls}`}>
                  Keputusan Default yang Diambil
                </h3>
                {editing ? (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        defaults_chosen: [
                          ...draft.defaults_chosen,
                          { question: "", decision: "", reason: "" }
                        ]
                      })
                    }
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${pillBtnCls}`}
                  >
                    <Plus className="h-3 w-3" />
                    <span>Tambah keputusan</span>
                  </button>
                ) : (
                  <span className={`font-mono text-[11px] tabular-nums ${subtleCls}`}>
                    {active.defaults_chosen.length} keputusan
                  </span>
                )}
              </div>

              {editing ? (
                <div className="space-y-3 p-5">
                  {draft.defaults_chosen.map((d, idx) => (
                    <div key={idx} className={`space-y-2 rounded-xl border p-3 ${dividerCls}`}>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={d.question}
                          onChange={(e) => {
                            const next = [...draft.defaults_chosen];
                            next[idx] = { ...next[idx], question: e.target.value };
                            setDraft({ ...draft, defaults_chosen: next });
                          }}
                          placeholder="Topik / Pertanyaan..."
                          className={fieldCls}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              defaults_chosen: draft.defaults_chosen.filter((_, i) => i !== idx)
                            })
                          }
                          aria-label="Hapus keputusan"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={d.decision}
                        onChange={(e) => {
                          const next = [...draft.defaults_chosen];
                          next[idx] = { ...next[idx], decision: e.target.value };
                          setDraft({ ...draft, defaults_chosen: next });
                        }}
                        placeholder="Keputusan final..."
                        className={fieldCls}
                      />
                      <input
                        type="text"
                        value={d.reason}
                        onChange={(e) => {
                          const next = [...draft.defaults_chosen];
                          next[idx] = { ...next[idx], reason: e.target.value };
                          setDraft({ ...draft, defaults_chosen: next });
                        }}
                        placeholder="Alasan singkat..."
                        className={fieldCls}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <div className={`divide-y ${divideYCls}`}>
                  {active.defaults_chosen.map((d, idx) => (
                    <div
                      key={idx}
                      className={`px-6 py-4 transition ${
                        isDay ? "hover:bg-slate-50/80" : "hover:bg-white/[0.025]"
                      }`}
                    >
                      <span className={`block font-mono text-[10.5px] uppercase tracking-wide ${subtleCls}`}>
                        {d.question}
                      </span>
                      <strong className={`mt-1 block text-[13px] font-semibold ${headingCls}`}>
                        {d.decision}
                      </strong>
                      {d.reason && (
                        <p className={`mt-1 text-xs leading-relaxed ${mutedCls}`}>{d.reason}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>

        {/* Right 5 cols: Assumptions + Success Signals & MVP Cuts */}
        <div className="space-y-4 lg:col-span-5">
          {(active.assumptions.length > 0 || editing) && (
            <section className={`overflow-hidden rounded-[22px] ${cardCls}`}>
              <div className={`flex items-center justify-between border-b px-6 py-4 ${dividerCls}`}>
                <div className={`flex items-center gap-2 text-[13px] font-semibold ${headingCls}`}>
                  <ShieldCheck className={`h-4 w-4 ${isDay ? "text-[#2563eb]" : "text-slate-300"}`} />
                  <span>Asumsi &amp; Validasi Cepat</span>
                </div>
                {editing ? (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        assumptions: [
                          ...draft.assumptions,
                          { text: "", confidence: "medium", validate: "" }
                        ]
                      })
                    }
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${pillBtnCls}`}
                  >
                    <Plus className="h-3 w-3" />
                    <span>Tambah</span>
                  </button>
                ) : (
                  <span className={`font-mono text-[11px] tabular-nums ${subtleCls}`}>
                    {active.assumptions.length} item
                  </span>
                )}
              </div>

              {editing ? (
                <div className="space-y-3 p-5">
                  {draft.assumptions.map((a, idx) => (
                    <div key={idx} className={`space-y-2 rounded-xl border p-3 ${dividerCls}`}>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={a.text}
                          onChange={(e) => {
                            const next = [...draft.assumptions];
                            next[idx] = { ...next[idx], text: e.target.value };
                            setDraft({ ...draft, assumptions: next });
                          }}
                          placeholder="Teks asumsi..."
                          className={fieldCls}
                        />
                        <select
                          value={a.confidence}
                          onChange={(e) => {
                            const next = [...draft.assumptions];
                            next[idx] = {
                              ...next[idx],
                              confidence: e.target.value as "high" | "medium" | "low"
                            };
                            setDraft({ ...draft, assumptions: next });
                          }}
                          className={`w-24 shrink-0 rounded-xl border px-2 py-2 text-xs outline-none ${
                            isDay
                              ? "border-slate-200 bg-white text-[#0f172a]"
                              : "border-white/12 bg-[#11131b] text-white"
                          }`}
                        >
                          <option value="high">HIGH</option>
                          <option value="medium">MED</option>
                          <option value="low">LOW</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              assumptions: draft.assumptions.filter((_, i) => i !== idx)
                            })
                          }
                          aria-label="Hapus asumsi"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={a.validate}
                        onChange={(e) => {
                          const next = [...draft.assumptions];
                          next[idx] = { ...next[idx], validate: e.target.value };
                          setDraft({ ...draft, assumptions: next });
                        }}
                        placeholder="Cara validasi cepat..."
                        className={fieldCls}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <div className={`divide-y ${divideYCls}`}>
                  {active.assumptions.map((a, idx) => (
                    <div
                      key={idx}
                      className={`px-6 py-4 transition ${
                        isDay ? "hover:bg-slate-50/80" : "hover:bg-white/[0.025]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <strong className={`text-[12.5px] font-semibold leading-snug ${headingCls}`}>
                          {a.text}
                        </strong>
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                            confidenceMap[a.confidence] || confidenceMap.medium
                          }`}
                        >
                          {a.confidence}
                        </span>
                      </div>
                      {a.validate && (
                        <p className={`mt-1.5 text-[11.5px] leading-relaxed ${mutedCls}`}>
                          <span className={`font-mono text-[10px] uppercase ${subtleCls}`}>Validasi · </span>
                          {a.validate}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {(active.cut_from_mvp.length > 0 || active.success_signals.length > 0 || editing) && (
            <section className={`overflow-hidden rounded-[22px] ${cardCls}`}>
              {(active.success_signals.length > 0 || editing) && (
                <div className="p-6">
                  <div className="mb-3.5 flex items-center justify-between">
                    <div
                      className={`flex items-center gap-2 text-[13px] font-semibold ${
                        isDay ? "text-emerald-700" : "text-emerald-300"
                      }`}
                    >
                      <Target className="h-4 w-4" />
                      <span>Sinyal Sukses MVP</span>
                    </div>
                    {editing && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({ ...draft, success_signals: [...draft.success_signals, ""] })
                        }
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${pillBtnCls}`}
                      >
                        <Plus className="h-3 w-3" />
                        <span>Tambah</span>
                      </button>
                    )}
                  </div>
                  {editing ? (
                    <div className="space-y-2">
                      {draft.success_signals.map((sig, i) => (
                        <div key={i} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={sig}
                            onChange={(e) => {
                              const next = [...draft.success_signals];
                              next[i] = e.target.value;
                              setDraft({ ...draft, success_signals: next });
                            }}
                            placeholder="Sinyal keberhasilan MVP..."
                            className={fieldCls}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setDraft({
                                ...draft,
                                success_signals: draft.success_signals.filter((_, idx) => idx !== i)
                              })
                            }
                            aria-label="Hapus sinyal"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <ul className="space-y-2.5 text-[12.5px] leading-relaxed">
                      {active.success_signals.map((sig, i) => (
                        <li key={i} className="flex items-start gap-2.5">
                          <CheckCircle2
                            className={`mt-0.5 h-4 w-4 shrink-0 ${
                              isDay ? "text-emerald-600" : "text-emerald-400"
                            }`}
                          />
                          <span className={isDay ? "text-[#1e293b]" : "text-slate-200"}>{sig}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {(active.cut_from_mvp.length > 0 || editing) && (
                <div
                  className={`p-6 ${
                    active.success_signals.length > 0 || editing ? `border-t ${dividerCls}` : ""
                  }`}
                >
                  <div className="mb-3 flex items-center justify-between">
                    <div className={`flex items-center gap-2 text-[13px] font-semibold ${mutedCls}`}>
                      <Scissors className="h-4 w-4" />
                      <span>Sengaja Dipotong dari MVP</span>
                    </div>
                    {editing && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({ ...draft, cut_from_mvp: [...draft.cut_from_mvp, ""] })
                        }
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${pillBtnCls}`}
                      >
                        <Plus className="h-3 w-3" />
                        <span>Tambah</span>
                      </button>
                    )}
                  </div>
                  {editing ? (
                    <div className="space-y-2">
                      {draft.cut_from_mvp.map((c, i) => (
                        <div key={i} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={c}
                            onChange={(e) => {
                              const next = [...draft.cut_from_mvp];
                              next[i] = e.target.value;
                              setDraft({ ...draft, cut_from_mvp: next });
                            }}
                            placeholder="Fitur di luar MVP..."
                            className={fieldCls}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setDraft({
                                ...draft,
                                cut_from_mvp: draft.cut_from_mvp.filter((_, idx) => idx !== i)
                              })
                            }
                            aria-label="Hapus item"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {active.cut_from_mvp.map((c, i) => (
                        <span
                          key={i}
                          className={`rounded-full border px-3 py-1 text-[11.5px] ${
                            isDay
                              ? "border-slate-200 bg-slate-50 text-[#475569]"
                              : "border-white/10 bg-white/[0.04] text-slate-300"
                          }`}
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      </div>

      {/* Discovery User Answers */}
      {active.user_answers.length > 0 && (
        <section className={`overflow-hidden rounded-[22px] ${cardCls}`}>
          <div className={`flex items-center justify-between border-b px-6 py-4 ${dividerCls}`}>
            <h3
              className={`font-mono text-[11px] font-semibold uppercase tracking-[0.14em] ${
                isDay ? "text-[#2563eb]" : "text-slate-300"
              }`}
            >
              Jawaban Discovery Tersimpan
            </h3>
            <span className={`font-mono text-[11px] tabular-nums ${subtleCls}`}>
              {active.user_answers.length} jawaban
            </span>
          </div>
          <div className={`grid grid-cols-1 divide-y md:grid-cols-2 md:divide-y-0 ${divideYCls}`}>
            {active.user_answers.map((ua, idx) => {
              const q = active.questions.find((item) => item.id === ua.question_id);
              return (
                <div
                  key={idx}
                  className={`px-6 py-4 text-xs ${
                    idx >= 2 ? `md:border-t ${dividerCls}` : ""
                  } ${idx % 2 === 1 ? `md:border-l ${dividerCls}` : ""}`}
                >
                  <span className={`font-mono text-[10px] uppercase ${subtleCls}`}>{ua.question_id}</span>
                  {q && <p className={`mt-1 leading-relaxed ${mutedCls}`}>{q.question}</p>}
                  <p className={`mt-1.5 text-[13px] font-semibold ${headingCls}`}>{ua.answer}</p>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
});

export function HealthStudioView({
  health,
  running,
  onAutoRepair,
  onReevaluate,
  onPickAuditModel,
  onJumpIssue
}: {
  health: HealthReport;
  running: boolean;
  onAutoRepair: () => void;
  onReevaluate: () => void;
  onPickAuditModel: () => void;
  onJumpIssue: (issue: HealthIssue) => void;
}) {
  const scoreColor =
    health.score >= 85
      ? "text-emerald-300"
      : health.score >= 60
        ? "text-amber-300"
        : "text-rose-300";

  const barColor =
    health.score >= 85
      ? "bg-emerald-400"
      : health.score >= 60
        ? "bg-amber-400"
        : "bg-rose-400";

  const stats = [
    { label: "Fitur", val: health.stats.features },
    { label: "Req MVP", val: health.stats.requirementsMvp },
    { label: "Milestone", val: health.stats.milestones },
    { label: "Task", val: health.stats.tasks },
    { label: "API", val: health.stats.apiContracts },
    { label: "Entitas", val: health.stats.entities }
  ];

  return (
    <div className="space-y-5">
      {/* Hero Health Score Panel */}
      <div className="glass-panel rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="grid h-16 w-16 place-items-center rounded-2xl border border-white/12 bg-white/[0.04]">
              <span className={`font-mono text-2xl font-bold ${scoreColor}`}>{health.score}</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                {health.ready ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-rose-400" />
                )}
                <h2 className="text-base font-semibold text-white">{health.label}</h2>
              </div>
              <p className="mt-1 text-xs text-[#a5a8b8]">
                <strong className={health.blockers.length ? "text-rose-300" : "text-emerald-300"}>
                  {health.blockers.length} Blocker
                </strong>{" "}
                ·{" "}
                <strong className="text-amber-300">{health.suggestions.length} Saran optimasi</strong>{" "}
                (saran tidak menahan Connect)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={running}
              onClick={onReevaluate}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.05] px-3 text-xs text-[#cfd4e6] transition hover:bg-white/12 hover:text-white disabled:opacity-45"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Cek Ulang (0 Token)</span>
            </button>
            <button
              type="button"
              onClick={onPickAuditModel}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.05] px-3 text-xs text-[#cfd4e6] transition hover:bg-white/12 hover:text-white"
            >
              <KeyRound className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>Model Audit</span>
            </button>
            {(health.blockers.length > 0 || health.suggestions.length > 0) && (
              <button
                type="button"
                disabled={running}
                onClick={onAutoRepair}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white px-4 text-xs font-semibold text-[#0e0f15] transition hover:bg-[#e3e6f2] disabled:opacity-45"
              >
                <Wrench className="h-3.5 w-3.5" />
                <span>1-Klik Auto-Repair</span>
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className={`h-full rounded-full transition-all duration-300 ${barColor}`}
            style={{ width: `${Math.max(4, Math.min(100, health.score))}%` }}
          />
        </div>

        {/* 6 KPI Pills */}
        <div className="mt-4 grid grid-cols-3 gap-2.5 sm:grid-cols-6">
          {stats.map((st) => (
            <div key={st.label} className="rounded-xl border border-white/8 bg-white/[0.025] px-3 py-2 text-center">
              <span className="block font-mono text-base font-semibold text-white">{st.val}</span>
              <span className="font-mono text-[10px] uppercase text-[#8d92a6]">{st.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Clean Ready Banner */}
      {health.blockers.length === 0 && (
        <div className="flex items-center gap-3 rounded-2xl border border-emerald-400/25 bg-emerald-500/10 px-5 py-4 text-xs text-emerald-200">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
          <div>
            <strong className="block text-sm text-white">0 Blocker — Rencana Siap Dieksekusi!</strong>
            <span>
              Semua referensi fitur, requirement, milestone, task, dan storage mode sudah sinkron tanpa cacat struktural.
            </span>
          </div>
        </div>
      )}

      {/* Blockers Section */}
      {health.blockers.length > 0 && (
        <div className="glass-panel rounded-2xl p-5">
          <h3 className="mb-3 font-mono text-xs uppercase tracking-wider text-rose-300">
            Blocker Wajib Beres Sebelum Connect ({health.blockers.length})
          </h3>
          <div className="space-y-2.5">
            {health.blockers.map((issue) => (
              <IssueCard key={issue.id} issue={issue} onJump={() => onJumpIssue(issue)} />
            ))}
          </div>
        </div>
      )}

      {/* Suggestions Section */}
      {health.suggestions.length > 0 && (
        <div className="glass-panel rounded-2xl p-5">
          <h3 className="mb-3 font-mono text-xs uppercase tracking-wider text-amber-300">
            Saran Optimasi Opsional ({health.suggestions.length})
          </h3>
          <div className="space-y-2.5">
            {health.suggestions.map((issue) => (
              <IssueCard key={issue.id} issue={issue} onJump={() => onJumpIssue(issue)} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function IssueCard({
  issue,
  onJump
}: {
  issue: HealthIssue;
  onJump: () => void;
}) {
  const isBlocker = issue.severity === "blocker";
  return (
    <div
      className={`rounded-xl border p-3.5 text-xs ${
        isBlocker
          ? "border-rose-400/25 bg-rose-500/[0.08]"
          : "border-amber-400/20 bg-amber-500/[0.05]"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-md px-2 py-0.5 font-mono text-[10.5px] font-semibold ${
              isBlocker ? "bg-rose-500/20 text-rose-200" : "bg-amber-500/20 text-amber-200"
            }`}
          >
            {issue.code}
          </span>
          <span className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] uppercase text-[#a5a8b8]">
            {issue.stage}
            {issue.targetId ? ` · ${issue.targetId}` : ""}
          </span>
        </div>

        <button
          type="button"
          onClick={onJump}
          className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.05] px-2.5 py-1 text-[11px] text-[#cfd4e6] transition hover:bg-white/12 hover:text-white"
        >
          <span>Inspeksi</span>
          <ArrowUpRight className="h-3 w-3" />
        </button>
      </div>

      <p className="mt-2 text-white">{issue.message}</p>
      {issue.fixHint && (
        <p className="mt-1 text-[11.5px] text-[#a5a8b8]">
          <strong className="text-[#cfd4e6]">Saran perbaikan:</strong> {issue.fixHint}
        </p>
      )}
    </div>
  );
}
