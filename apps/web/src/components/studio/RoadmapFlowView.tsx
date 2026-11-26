"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  ArrowUpRight,
  CheckCircle2,
  Flag,
  GitBranch,
  Layers,
  List,
  Network,
  Sparkles,
  X
} from "lucide-react";
import type { PrdDoc, RoadmapDoc, TaskItem, TasksDoc } from "@/lib/plan-engine/schema";
import {
  buildRoadmapGraphData,
  matchTaskToFeature,
  type RoadmapGraphNodeData
} from "@/lib/plan-engine/studio-helpers";

type SelectionState =
  | { kind: "feature"; featureName: string }
  | { kind: "milestone"; milestoneId: string }
  | null;

type PlanFlowNodeType = Node<RoadmapGraphNodeData, "planNode">;

function PlanFlowNode({ data, selected }: NodeProps<PlanFlowNodeType>) {
  const pct = data.totalTasks > 0 ? Math.round((data.doneTasks / data.totalTasks) * 100) : 0;
  const allDone = data.totalTasks > 0 && data.doneTasks === data.totalTasks;

  const borderClass =
    data.kind === "root"
      ? "border-[var(--accent-border)] bg-[#14172a]/95 shadow-[0_0_32px_rgba(143,155,255,0.22)]"
      : selected
        ? "border-white/55 bg-[#191d33]/95 shadow-[0_0_28px_rgba(143,155,255,0.3)]"
        : data.kind === "milestone"
          ? "border-indigo-400/30 bg-[#121524]/92 hover:border-indigo-300/50"
          : "border-white/15 bg-[#10131f]/92 hover:border-teal-300/45";

  return (
    <div
      className={`w-[258px] rounded-2xl border px-3.5 py-3 text-left transition ${borderClass}`}
    >
      {data.kind !== "root" && (
        <Handle
          type="target"
          position={Position.Left}
          className="!h-2.5 !w-2.5 !border-2 !border-[#0d0f18] !bg-[var(--accent)]"
        />
      )}

      <div className="flex items-center justify-between gap-2">
        <span
          className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
            data.kind === "root"
              ? "bg-[var(--accent-soft)] text-[var(--accent)]"
              : data.kind === "milestone"
                ? "bg-indigo-500/20 text-indigo-300"
                : "bg-teal-500/15 text-teal-300"
          }`}
        >
          {data.code}
        </span>

        <div className="flex items-center gap-1.5">
          {data.effort && (
            <span className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] text-[#a5a8b8]">
              Effort {data.effort}
            </span>
          )}
          {data.phase && (
            <span className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] text-[#a5a8b8]">
              {data.phase}
            </span>
          )}
          <span
            className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-medium ${
              allDone
                ? "bg-emerald-500/20 text-emerald-300"
                : "bg-white/[0.07] text-[#cfd4e6]"
            }`}
          >
            {data.doneTasks}/{data.totalTasks}
          </span>
        </div>
      </div>

      <h4 className="mt-2 line-clamp-1 text-xs font-semibold text-white">{data.title}</h4>
      <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-[#8d92a6]">{data.subtitle}</p>

      <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-white/10">
        <div
          className={`h-full rounded-full transition-all ${
            allDone ? "bg-emerald-400" : "bg-[var(--accent)]"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>

      {data.kind !== "feature" && (
        <Handle
          type="source"
          position={Position.Right}
          className="!h-2.5 !w-2.5 !border-2 !border-[#0d0f18] !bg-[var(--teal)]"
        />
      )}
    </div>
  );
}

const NODE_TYPES = { planNode: PlanFlowNode };

export function RoadmapFlowView({
  prd,
  roadmap,
  tasksDoc,
  initialFocusFeature,
  onOpenTask
}: {
  prd?: PrdDoc | null;
  roadmap: RoadmapDoc;
  tasksDoc?: TasksDoc | null;
  initialFocusFeature?: string | null;
  onOpenTask?: (taskId: string) => void;
}) {
  const [viewMode, setViewMode] = useState<"graph" | "timeline">("graph");
  const [selection, setSelection] = useState<SelectionState>(null);

  useEffect(() => {
    if (initialFocusFeature) {
      setSelection({ kind: "feature", featureName: initialFocusFeature });
    }
  }, [initialFocusFeature]);

  const graphSpec = useMemo(
    () => buildRoadmapGraphData(prd, roadmap, tasksDoc),
    [prd, roadmap, tasksDoc]
  );

  const flowNodes: PlanFlowNodeType[] = useMemo(
    () =>
      graphSpec.nodes.map((n) => ({
        ...n,
        selected:
          (selection?.kind === "feature" && n.data.featureName === selection.featureName) ||
          (selection?.kind === "milestone" && n.data.milestoneId === selection.milestoneId && n.data.kind === "milestone")
      })),
    [graphSpec.nodes, selection]
  );

  const flowEdges: Edge[] = useMemo(
    () =>
      graphSpec.edges.map((e) => ({
        ...e,
        type: "smoothstep",
        style: { stroke: "rgba(143, 155, 255, 0.45)", strokeWidth: 1.75 },
        markerEnd: { type: MarkerType.ArrowClosed, color: "rgba(143, 155, 255, 0.7)", width: 16, height: 16 }
      })),
    [graphSpec.edges]
  );

  const tasks = tasksDoc?.tasks || [];
  const totalDone = tasks.filter((t) => t.status === "selesai").length;

  const selectedFeature = useMemo(() => {
    if (selection?.kind !== "feature") return null;
    return (
      prd?.features.find(
        (f) => f.name.toLowerCase() === selection.featureName.toLowerCase()
      ) || null
    );
  }, [selection, prd]);

  const selectedMilestone = useMemo(() => {
    if (selection?.kind !== "milestone") return null;
    return roadmap.milestones.find((m) => m.id === selection.milestoneId) || null;
  }, [selection, roadmap]);

  const selectedTasks: TaskItem[] = useMemo(() => {
    if (selectedFeature) {
      return tasks.filter((t) => matchTaskToFeature(t, selectedFeature));
    }
    if (selectedMilestone) {
      return tasks.filter((t) => t.milestone_ref.toLowerCase() === selectedMilestone.id.toLowerCase());
    }
    return [];
  }, [selectedFeature, selectedMilestone, tasks]);

  const selectedApis = useMemo(() => {
    if (!selectedFeature || !prd) return [];
    const target = selectedFeature.name.toLowerCase();
    return prd.api_contracts.filter(
      (a) => a.feature_ref && (a.feature_ref.toLowerCase().includes(target) || target.includes(a.feature_ref.toLowerCase()))
    );
  }, [selectedFeature, prd]);

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-xl border border-white/10 bg-white/[0.04] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("graph")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs transition ${
                viewMode === "graph"
                  ? "bg-white/14 font-medium text-white"
                  : "text-[#a5a8b8] hover:text-white"
              }`}
            >
              <Network className="h-3.5 w-3.5" />
              <span>Node Graph</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("timeline")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs transition ${
                viewMode === "timeline"
                  ? "bg-white/14 font-medium text-white"
                  : "text-[#a5a8b8] hover:text-white"
              }`}
            >
              <List className="h-3.5 w-3.5" />
              <span>Timeline</span>
            </button>
          </div>

          <span className="text-xs text-[#a5a8b8]">
            Klik node <strong className="text-white">Milestone</strong> atau{" "}
            <strong className="text-white">Fitur</strong> untuk membuka spesifikasi &amp; daftar task.
          </span>
        </div>

        <div className="flex items-center gap-2 font-mono text-[11px] text-[#a5a8b8]">
          <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1">
            {roadmap.milestones.length} Milestone
          </span>
          <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1">
            {prd?.features.length || 0} Fitur
          </span>
          <span className="rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1 text-emerald-300">
            {totalDone}/{tasks.length} Task selesai
          </span>
        </div>
      </div>

      {/* Main Graph or Timeline */}
      {viewMode === "graph" ? (
        <div className="glass-panel relative h-[420px] w-full overflow-hidden rounded-2xl sm:h-[520px] lg:h-[560px]">
          <ReactFlow
            colorMode="dark"
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={NODE_TYPES}
            fitView
            fitViewOptions={{ padding: 0.18 }}
            minZoom={0.4}
            maxZoom={1.6}
            nodesDraggable={false}
            nodesConnectable={false}
            proOptions={{ hideAttribution: true }}
            onNodeClick={(_evt, node) => {
              const d = node.data as RoadmapGraphNodeData;
              if (d.kind === "feature" && d.featureName) {
                setSelection({ kind: "feature", featureName: d.featureName });
              } else if (d.kind === "milestone" && d.milestoneId) {
                setSelection({ kind: "milestone", milestoneId: d.milestoneId });
              }
            }}
          >
            <Background
              variant={BackgroundVariant.Dots}
              gap={22}
              size={1.2}
              color="rgba(255,255,255,0.14)"
            />
            <Controls showInteractive={false} />
          </ReactFlow>

          {/* Bottom-left Graph Legend */}
          <div className="pointer-events-none absolute bottom-3 left-14 hidden items-center gap-3 rounded-xl border border-white/10 bg-[#0d0f18]/85 px-3 py-1.5 font-mono text-[10.5px] text-[#a5a8b8] backdrop-blur-md sm:flex">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
              Root Proyek
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-indigo-400" />
              Milestone (M-xxx)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-teal-400" />
              Fitur Inti (F-xxx)
            </span>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {roadmap.milestones
            .slice()
            .sort((a, b) => a.order - b.order)
            .map((m) => {
              const mTasks = tasks.filter(
                (t) => t.milestone_ref.toLowerCase() === m.id.toLowerCase()
              );
              const mDone = mTasks.filter((t) => t.status === "selesai").length;
              return (
                <div
                  key={m.id}
                  onClick={() => setSelection({ kind: "milestone", milestoneId: m.id })}
                  className="glass-panel cursor-pointer rounded-2xl p-5 transition hover:border-white/25"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="rounded-lg border border-indigo-400/35 bg-indigo-500/15 px-2.5 py-0.5 font-mono text-xs font-semibold text-indigo-300">
                        {m.id}
                      </span>
                      <h3 className="text-sm font-semibold text-white">{m.title}</h3>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-[11px]">
                      <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[#a5a8b8]">
                        Effort {m.effort}
                      </span>
                      <span className="rounded-full bg-white/[0.08] px-2.5 py-0.5 text-white">
                        {mDone}/{mTasks.length} task
                      </span>
                    </div>
                  </div>

                  {m.outcome && <p className="mt-2 text-xs text-[#a5a8b8]">{m.outcome}</p>}

                  {m.feature_refs.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {m.feature_refs.map((fr, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelection({ kind: "feature", featureName: fr });
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-teal-400/25 bg-teal-500/10 px-2.5 py-0.5 text-[11px] text-teal-200 transition hover:bg-teal-500/20"
                        >
                          <Sparkles className="h-2.5 w-2.5" />
                          <span>{fr}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {m.exit_criteria.length > 0 && (
                    <ul className="mt-3 space-y-1 border-t border-white/8 pt-2.5 text-xs text-[#cfd4e6]">
                      {m.exit_criteria.map((ec, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400/80" />
                          <span>{ec}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
        </div>
      )}

      {/* Sequencing Notes & Release Plan */}
      {(roadmap.sequencing_notes.length > 0 || roadmap.release_plan.length > 0) && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {roadmap.sequencing_notes.length > 0 && (
            <div className="glass-panel rounded-2xl p-5">
              <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-white">
                <GitBranch className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>Catatan Urutan Eksekusi</span>
              </div>
              <ul className="space-y-1.5 text-xs text-[#a5a8b8]">
                {roadmap.sequencing_notes.map((note, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[var(--accent)]" />
                    <span>{note}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {roadmap.release_plan.length > 0 && (
            <div className="glass-panel rounded-2xl p-5">
              <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-white">
                <Flag className="h-3.5 w-3.5 text-[var(--teal)]" />
                <span>Rencana Rilis Bertahap</span>
              </div>
              <div className="space-y-2">
                {roadmap.release_plan.map((rp, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-2.5 rounded-xl border border-white/8 bg-white/[0.025] px-3 py-2 text-xs"
                  >
                    <span className="font-mono text-[11px] font-semibold text-[var(--teal)]">
                      {rp.milestone_ref}
                    </span>
                    <span className="text-[#cfd4e6]">{rp.what_ships}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Feature / Milestone Spec Side Drawer */}
      {(selectedFeature || selectedMilestone) && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-sm"
          onClick={() => setSelection(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Spesifikasi Roadmap"
            className="glass-strong flex h-full w-[min(460px,94vw)] flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-white/10 p-5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--accent)]">
                    {selectedFeature ? selectedFeature.id || "FITUR" : selectedMilestone?.id}
                  </span>
                  {selectedFeature && (
                    <span className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] text-[#a5a8b8]">
                      {selectedFeature.phase} · {selectedFeature.priority}
                    </span>
                  )}
                  {selectedMilestone && (
                    <span className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] text-[#a5a8b8]">
                      Effort {selectedMilestone.effort}
                    </span>
                  )}
                </div>
                <h3 className="mt-2 text-base font-semibold text-white">
                  {selectedFeature ? selectedFeature.name : selectedMilestone?.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelection(null)}
                className="rounded-lg p-1.5 text-[#a5a8b8] hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
              {selectedFeature && (
                <>
                  {(selectedFeature.summary || selectedFeature.goal) && (
                    <div className="space-y-2">
                      {selectedFeature.summary && (
                        <p className="leading-relaxed text-[#cfd4e6]">{selectedFeature.summary}</p>
                      )}
                      {selectedFeature.goal && selectedFeature.goal !== selectedFeature.summary && (
                        <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-3 text-white">
                          <span className="block font-mono text-[10px] uppercase text-[var(--accent)]">
                            Tujuan Fitur
                          </span>
                          <p className="mt-1">{selectedFeature.goal}</p>
                        </div>
                      )}
                    </div>
                  )}

                  {selectedFeature.done_when.length > 0 && (
                    <div>
                      <h4 className="mb-2 font-mono text-[10.5px] uppercase tracking-wider text-emerald-300">
                        Selesai Bila (Done When)
                      </h4>
                      <ul className="space-y-1.5 text-[#cfd4e6]">
                        {selectedFeature.done_when.map((dw, i) => (
                          <li key={i} className="flex items-start gap-2 rounded-lg border border-white/8 bg-white/[0.025] px-3 py-2">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                            <span>{dw}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {selectedFeature.sub_features.length > 0 && (
                    <div>
                      <h4 className="mb-2 font-mono text-[10.5px] uppercase tracking-wider text-[#8d92a6]">
                        Sub-Fitur ({selectedFeature.sub_features.length})
                      </h4>
                      <div className="space-y-1.5">
                        {selectedFeature.sub_features.map((sf, i) => {
                          const name = typeof sf === "string" ? sf : sf.name;
                          const desc = typeof sf === "string" ? "" : sf.description;
                          return (
                            <div key={i} className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
                              <strong className="text-white">{name}</strong>
                              {desc && <p className="mt-0.5 text-[#8d92a6]">{desc}</p>}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {selectedApis.length > 0 && (
                    <div>
                      <h4 className="mb-2 font-mono text-[10.5px] uppercase tracking-wider text-[#8d92a6]">
                        API Terkait
                      </h4>
                      <div className="space-y-1.5">
                        {selectedApis.map((api, i) => (
                          <div key={i} className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/30 px-3 py-2 font-mono text-[11px]">
                            <span className="font-semibold text-[var(--teal)]">{api.method}</span>
                            <span className="truncate text-white">{api.path}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              {selectedMilestone && (
                <>
                  {selectedMilestone.outcome && (
                    <div className="rounded-xl border border-indigo-400/25 bg-indigo-500/10 p-3.5 text-[#e4e7f5]">
                      <span className="block font-mono text-[10px] uppercase text-indigo-300">Outcome Milestone</span>
                      <p className="mt-1 leading-relaxed">{selectedMilestone.outcome}</p>
                    </div>
                  )}

                  {selectedMilestone.exit_criteria.length > 0 && (
                    <div>
                      <h4 className="mb-2 font-mono text-[10.5px] uppercase tracking-wider text-emerald-300">
                        Exit Criteria
                      </h4>
                      <ul className="space-y-1.5 text-[#cfd4e6]">
                        {selectedMilestone.exit_criteria.map((ec, i) => (
                          <li key={i} className="flex items-start gap-2 rounded-lg border border-white/8 bg-white/[0.025] px-3 py-2">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                            <span>{ec}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {selectedMilestone.feature_refs.length > 0 && (
                    <div>
                      <h4 className="mb-2 font-mono text-[10.5px] uppercase tracking-wider text-[#8d92a6]">
                        Fitur di Milestone Ini
                      </h4>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedMilestone.feature_refs.map((fr, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setSelection({ kind: "feature", featureName: fr })}
                            className="inline-flex items-center gap-1 rounded-full border border-teal-400/30 bg-teal-500/12 px-2.5 py-1 text-xs text-teal-200 hover:bg-teal-500/25"
                          >
                            <Layers className="h-3 w-3" />
                            <span>{fr}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* Linked Tasks */}
              <div>
                <h4 className="mb-2 font-mono text-[10.5px] uppercase tracking-wider text-[#8d92a6]">
                  Daftar Task Terkait ({selectedTasks.length})
                </h4>
                {selectedTasks.length === 0 ? (
                  <p className="rounded-xl border border-white/8 bg-white/[0.02] p-3 text-[#6e7285]">
                    Belum ada task terhubung untuk item ini.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedTasks.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setSelection(null);
                          onOpenTask?.(t.id);
                        }}
                        className="flex w-full items-start justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-[var(--accent-border)] hover:bg-white/[0.06]"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[11px] font-semibold text-[var(--accent)]">
                              {t.id}
                            </span>
                            <span className="rounded bg-white/8 px-1.5 py-0.5 font-mono text-[10px] text-[#a5a8b8]">
                              {t.layer}
                            </span>
                          </div>
                          <p className="mt-1 font-medium text-white">{t.title}</p>
                        </div>
                        <ArrowUpRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6e7285]" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
