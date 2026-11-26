"use client";

import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Compass,
  HelpCircle,
  KeyRound,
  RefreshCw,
  Scissors,
  ShieldCheck,
  Sparkles,
  Target,
  Wrench
} from "lucide-react";
import type { BriefDoc, HealthIssue, HealthReport } from "@/lib/plan-engine/schema";

const CONFIDENCE_STYLE: Record<string, string> = {
  high: "border-emerald-400/30 bg-emerald-500/12 text-emerald-300",
  medium: "border-amber-400/30 bg-amber-500/12 text-amber-300",
  low: "border-rose-400/30 bg-rose-500/12 text-rose-300"
};

export function BriefStudioView({
  brief,
  onReopenDiscovery
}: {
  brief: BriefDoc;
  onReopenDiscovery?: () => void;
}) {
  const totalDiscoveryQ = (brief.questions?.length || 0) + (brief.ai_questions?.length || 0);
  return (
    <div className="space-y-5">
      {/* Hero First Win & Brief */}
      <div className="glass-panel rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {brief.domain_pack && (
              <span className="rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--accent)]">
                domain: {brief.domain_pack}
              </span>
            )}
            {brief.audience && (
              <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] text-[#cfd4e6]">
                Audiens: {brief.audience}
              </span>
            )}
          </div>

          {onReopenDiscovery && totalDiscoveryQ > 0 && (
            <button
              type="button"
              onClick={onReopenDiscovery}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.05] px-3 py-1.5 text-xs text-[#cfd4e6] transition hover:bg-white/12 hover:text-white"
            >
              <HelpCircle className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>Jawab / Ubah Discovery ({totalDiscoveryQ})</span>
            </button>
          )}
        </div>

        <h2 className="mt-3 text-xl font-semibold text-white">{brief.project_name}</h2>
        {brief.one_liner && <p className="mt-1 text-sm text-[#cfd4e6]">{brief.one_liner}</p>}

        {brief.first_win && (
          <div className="mt-4 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-4">
            <div className="flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-wider text-[var(--accent)]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Kemenangan Pertama (First Win)</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-white">{brief.first_win}</p>
          </div>
        )}

        {brief.brief && (
          <p className="mt-4 text-xs leading-relaxed text-[#a5a8b8]">{brief.brief}</p>
        )}
      </div>

      {/* Bento 2-col details */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {brief.primary_workflows.length > 0 && (
          <div className="glass-panel rounded-2xl p-5">
            <div className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-white">
              <Compass className="h-3.5 w-3.5 text-[var(--teal)]" />
              <span>Alur Utama (Primary Workflows)</span>
            </div>
            <ol className="space-y-2 text-xs text-[#cfd4e6]">
              {brief.primary_workflows.map((wf, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2.5 rounded-xl border border-white/8 bg-white/[0.025] px-3 py-2.5"
                >
                  <span className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-white/10 font-mono text-[10px] text-white">
                    {idx + 1}
                  </span>
                  <span>{wf}</span>
                </li>
              ))}
            </ol>
          </div>
        )}

        {brief.assumptions.length > 0 && (
          <div className="glass-panel rounded-2xl p-5">
            <div className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-white">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>Asumsi &amp; Validasi Cepat</span>
            </div>
            <div className="space-y-2">
              {brief.assumptions.map((a, idx) => (
                <div key={idx} className="rounded-xl border border-white/8 bg-white/[0.025] p-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <strong className="text-white">{a.text}</strong>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase ${
                        CONFIDENCE_STYLE[a.confidence] || CONFIDENCE_STYLE.medium
                      }`}
                    >
                      {a.confidence}
                    </span>
                  </div>
                  {a.validate && (
                    <p className="mt-1 text-[11.5px] text-[#8d92a6]">Validasi: {a.validate}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {brief.defaults_chosen.length > 0 && (
          <div className="glass-panel rounded-2xl p-5">
            <div className="mb-3 text-xs font-semibold text-white">Keputusan Default yang Diambil</div>
            <div className="space-y-2 text-xs">
              {brief.defaults_chosen.map((d, idx) => (
                <div key={idx} className="rounded-xl border border-white/8 bg-white/[0.025] p-3">
                  <span className="font-mono text-[10.5px] text-[#8d92a6]">{d.question}</span>
                  <strong className="mt-0.5 block text-white">{d.decision}</strong>
                  {d.reason && <p className="mt-0.5 text-[11.5px] text-[#a5a8b8]">{d.reason}</p>}
                </div>
              ))}
            </div>
          </div>
        )}

        {(brief.cut_from_mvp.length > 0 || brief.success_signals.length > 0) && (
          <div className="glass-panel space-y-4 rounded-2xl p-5">
            {brief.success_signals.length > 0 && (
              <div>
                <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                  <Target className="h-3.5 w-3.5" />
                  <span>Sinyal Sukses MVP</span>
                </div>
                <ul className="space-y-1.5 text-xs text-[#cfd4e6]">
                  {brief.success_signals.map((sig, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      <span>{sig}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {brief.cut_from_mvp.length > 0 && (
              <div className={brief.success_signals.length > 0 ? "border-t border-white/10 pt-4" : ""}>
                <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#a5a8b8]">
                  <Scissors className="h-3.5 w-3.5" />
                  <span>Sengaja Dipotong dari MVP</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {brief.cut_from_mvp.map((c, i) => (
                    <span
                      key={i}
                      className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11.5px] text-[#a5a8b8]"
                    >
                      {c}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Discovery User Answers */}
      {brief.user_answers.length > 0 && (
        <div className="glass-panel rounded-2xl p-5">
          <h3 className="mb-3 font-mono text-[11px] uppercase tracking-wider text-[var(--accent)]">
            Jawaban Discovery Tersimpan ({brief.user_answers.length})
          </h3>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {brief.user_answers.map((ua, idx) => {
              const q = brief.questions.find((item) => item.id === ua.question_id);
              return (
                <div key={idx} className="rounded-xl border border-white/10 bg-white/[0.025] p-3 text-xs">
                  <span className="font-mono text-[10px] text-[#8d92a6]">{ua.question_id}</span>
                  {q && <p className="mt-0.5 text-[#a5a8b8]">{q.question}</p>}
                  <p className="mt-1.5 font-medium text-white">{ua.answer}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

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
