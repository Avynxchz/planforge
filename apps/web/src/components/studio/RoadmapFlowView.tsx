"use client";

import { memo, useEffect, useMemo, useState } from "react";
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
  Check,
  CheckCircle2,
  Flag,
  GitBranch,
  Layers,
  List,
  Network,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X
} from "lucide-react";
import type { PrdDoc, RoadmapDoc, TaskItem, TasksDoc } from "@/lib/plan-engine/schema";
import {
  buildRoadmapGraphData,
  matchTaskToFeature,
  type RoadmapGraphNodeData
} from "@/lib/plan-engine/studio-helpers";
import type { StudioSurfaceTone } from "../workspace/WorkspaceHeader";

type MilestoneItem = RoadmapDoc["milestones"][number];

type SelectionState =
  | { kind: "feature"; featureName: string }
  | { kind: "milestone"; milestoneId: string }
  | null;

type RoadmapFlowNodeData = RoadmapGraphNodeData & {
  surfaceTone: StudioSurfaceTone;
};

type PlanFlowNodeType = Node<RoadmapFlowNodeData, "planNode">;

/**
 * Knotwire / Cables Capsule Node — hairline glass/solid capsule with left icon tile,
 * floating completion checkmark badge, tactile cable port sockets, and micro progress rail.
 */
function PlanFlowNode({ data, selected }: NodeProps<PlanFlowNodeType>) {
  const isDay = data.surfaceTone === "day";
  const pct = data.totalTasks > 0 ? Math.round((data.doneTasks / data.totalTasks) * 100) : 0;
  const allDone = data.totalTasks > 0 && data.doneTasks === data.totalTasks;
  const hasProgress = data.doneTasks > 0;

  const NodeIcon =
    data.kind === "root" ? Layers : data.kind === "milestone" ? Flag : Sparkles;

  const shellCls = isDay
    ? selected
      ? "border-[#2563eb] bg-white shadow-[0_0_0_2px_rgba(37,99,235,0.18),0_12px_28px_rgba(15,45,110,0.12)]"
      : allDone
        ? "border-emerald-300 bg-white shadow-[0_8px_24px_rgba(5,150,105,0.10)]"
        : data.kind === "root"
          ? "border-blue-300 bg-white shadow-[0_10px_28px_rgba(37,99,235,0.12)]"
          : "border-slate-200/95 bg-white shadow-[0_6px_18px_rgba(15,45,110,0.06)] hover:border-blue-300"
    : selected
      ? "border-white/55 bg-[#131922] shadow-[0_0_0_1px_rgba(255,255,255,0.25),0_14px_34px_rgba(0,0,0,0.62)]"
      : allDone
        ? "border-emerald-400/45 bg-[#0d1514] shadow-[0_0_24px_rgba(52,211,153,0.16)]"
        : data.kind === "root"
          ? "border-emerald-400/40 bg-[#0d1418] shadow-[0_0_28px_rgba(52,211,153,0.16)]"
          : data.kind === "milestone"
            ? "border-white/[0.13] bg-[#0e1118] hover:border-emerald-400/35"
            : "border-white/[0.10] bg-[#0b0e14] hover:border-white/28";

  const iconTileCls = isDay
    ? allDone
      ? "border-emerald-200 bg-emerald-50 text-emerald-600"
      : data.kind === "root"
        ? "border-blue-200 bg-blue-50 text-[#2563eb]"
        : data.kind === "milestone"
          ? "border-indigo-200 bg-indigo-50 text-indigo-600"
          : "border-slate-200 bg-slate-50 text-[#475569]"
    : allDone || data.kind === "root"
      ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
      : data.kind === "milestone"
        ? "border-white/14 bg-white/[0.06] text-slate-200"
        : "border-white/10 bg-white/[0.04] text-slate-300";

  const portBaseCls = isDay
    ? "!h-2.5 !w-2.5 !border-2 !border-white"
    : "!h-2.5 !w-2.5 !border-2 !border-[#090c11]";

  return (
    <div
      className={`relative w-[264px] rounded-[18px] border px-3.5 py-3 text-left transition ${shellCls}`}
    >
      {/* Floating Knotwire Completion Checkmark Badge */}
      {allDone && (
        <span
          title="Seluruh task selesai"
          className="absolute -right-1.5 -top-1.5 z-10 grid h-5 w-5 place-items-center rounded-full bg-emerald-500 text-white shadow-[0_4px_12px_rgba(16,185,129,0.45)]"
        >
          <Check className="h-3 w-3 stroke-[2.8]" />
        </span>
      )}

      {data.kind !== "root" && (
        <Handle
          type="target"
          position={Position.Left}
          className={`${portBaseCls} ${
            allDone || hasProgress
              ? isDay
                ? "!bg-[#2563eb]"
                : "!bg-emerald-400"
              : isDay
                ? "!bg-slate-400"
                : "!bg-slate-500"
          }`}
        />
      )}

      <div className="flex items-start gap-2.5">
        {/* Knotwire Left Square Icon Tile */}
        <span
          className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl border ${iconTileCls}`}
        >
          <NodeIcon className="h-4 w-4" />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1.5">
            <span
              className={`font-mono text-[10px] font-semibold uppercase tracking-wider ${
                isDay
                  ? data.kind === "root"
                    ? "text-[#2563eb]"
                    : data.kind === "milestone"
                      ? "text-indigo-600"
                      : "text-[#64748b]"
                  : data.kind === "root" || allDone
                    ? "text-emerald-300"
                    : "text-slate-400"
              }`}
            >
              {data.code}
            </span>

            <div className="flex items-center gap-1">
              {data.effort && (
                <span
                  className={`rounded-full border px-1.5 py-0.5 font-mono text-[9.5px] ${
                    isDay
                      ? "border-slate-200 bg-slate-50 text-[#475569]"
                      : "border-white/10 bg-white/[0.04] text-slate-400"
                  }`}
                >
                  {data.effort}
                </span>
              )}
              {data.phase && (
                <span
                  className={`rounded-full border px-1.5 py-0.5 font-mono text-[9.5px] ${
                    isDay
                      ? "border-slate-200 bg-slate-50 text-[#475569]"
                      : "border-white/10 bg-white/[0.04] text-slate-400"
                  }`}
                >
                  {data.phase}
                </span>
              )}
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[9.5px] font-semibold tabular-nums ${
                  allDone
                    ? isDay
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-emerald-500/20 text-emerald-300"
                    : isDay
                      ? "bg-slate-100 text-[#334155]"
                      : "bg-white/[0.08] text-slate-200"
                }`}
              >
                {data.doneTasks}/{data.totalTasks}
              </span>
            </div>
          </div>

          <h4
            className={`mt-1 line-clamp-1 text-[12.5px] font-semibold leading-snug ${
              isDay ? "text-[#0f172a]" : "text-white"
            }`}
          >
            {data.title}
          </h4>
          <p
            className={`mt-0.5 line-clamp-2 text-[10.5px] leading-snug ${
              isDay ? "text-[#64748b]" : "text-slate-400"
            }`}
          >
            {data.subtitle}
          </p>
        </div>
      </div>

      {/* Micro Progress Filament */}
      <div
        className={`mt-2.5 h-[2.5px] w-full overflow-hidden rounded-full ${
          isDay ? "bg-slate-100" : "bg-white/[0.08]"
        }`}
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            allDone
              ? "bg-emerald-500"
              : isDay
                ? "bg-[#2563eb]"
                : "bg-emerald-400"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>

      {data.kind !== "feature" && (
        <Handle
          type="source"
          position={Position.Right}
          className={`${portBaseCls} ${
            data.kind === "root" || allDone || hasProgress
              ? isDay
                ? "!bg-[#2563eb]"
                : "!bg-emerald-400"
              : isDay
                ? "!bg-slate-400"
                : "!bg-slate-500"
          }`}
        />
      )}
    </div>
  );
}

const NODE_TYPES = { planNode: PlanFlowNode };

/**
 * [C3] Roadmap Node-Graph & Timeline — inspired by uberdesigner knotwire/cables.
 * Dot-grid canvas with dual-corner subtle ambient mist, smooth cubic bezier cables + dashed
 * feature sub-wires, live glowing signals, floating bottom dock, Timeline view, and inline
 * Milestone manual editing persisted directly to DB.
 */
export const RoadmapFlowView = memo(function RoadmapFlowView({
  prd,
  roadmap,
  tasksDoc,
  surfaceTone = "night",
  initialFocusFeature,
  onOpenTask,
  onSaveMilestone
}: {
  prd?: PrdDoc | null;
  roadmap: RoadmapDoc;
  tasksDoc?: TasksDoc | null;
  surfaceTone?: StudioSurfaceTone;
  initialFocusFeature?: string | null;
  onOpenTask?: (taskId: string) => void;
  onSaveMilestone?: (updated: MilestoneItem) => void;
}) {
  const isDay = surfaceTone === "day";
  const isNight = surfaceTone === "night";

  const [viewMode, setViewMode] = useState<"graph" | "timeline">("graph");
  const [selection, setSelection] = useState<SelectionState>(null);
  const [editingMilestone, setEditingMilestone] = useState(false);
  const [milestoneDraft, setMilestoneDraft] = useState<MilestoneItem | null>(null);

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
        data: { ...n.data, surfaceTone },
        selected:
          (selection?.kind === "feature" && n.data.featureName === selection.featureName) ||
          (selection?.kind === "milestone" &&
            n.data.milestoneId === selection.milestoneId &&
            n.data.kind === "milestone")
      })),
    [graphSpec.nodes, selection, surfaceTone]
  );

  // Knotwire / Cables Edges: smooth cubic bezier main wires + dashed feature sub-wires
  const flowEdges: Edge[] = useMemo(() => {
    const nodeById = new Map(graphSpec.nodes.map((n) => [n.id, n]));
    return graphSpec.edges.map((e) => {
      const targetNode = nodeById.get(e.target);
      const isFeatureWire = targetNode?.data.kind === "feature";
      const isActivePath =
        Boolean(targetNode && targetNode.data.doneTasks > 0) ||
        (selection?.kind === "milestone" && targetNode?.data.milestoneId === selection.milestoneId) ||
        (selection?.kind === "feature" && targetNode?.data.featureName === selection.featureName);

      const strokeColor = isActivePath
        ? isDay
          ? "#2563eb"
          : "#34d399"
        : isFeatureWire
          ? isDay
            ? "rgba(100, 116, 139, 0.42)"
            : "rgba(148, 163, 184, 0.30)"
          : isDay
            ? "rgba(37, 99, 235, 0.40)"
            : "rgba(52, 211, 153, 0.38)";

      return {
        ...e,
        type: "default",
        animated: isActivePath || !isFeatureWire,
        className: isActivePath
          ? isDay
            ? "pf-cable-glow-day"
            : "pf-cable-glow-night"
          : undefined,
        style: {
          stroke: strokeColor,
          strokeWidth: isActivePath ? 2.1 : isFeatureWire ? 1.4 : 1.7,
          strokeDasharray: isFeatureWire ? "5 4" : undefined
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: strokeColor,
          width: 14,
          height: 14
        }
      };
    });
  }, [graphSpec.edges, graphSpec.nodes, selection, isDay]);

  const tasks = useMemo(() => tasksDoc?.tasks || [], [tasksDoc?.tasks]);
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

  useEffect(() => {
    setEditingMilestone(false);
    setMilestoneDraft(selectedMilestone);
  }, [selectedMilestone]);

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
      (a) =>
        a.feature_ref &&
        (a.feature_ref.toLowerCase().includes(target) || target.includes(a.feature_ref.toLowerCase()))
    );
  }, [selectedFeature, prd]);

  function handleCommitMilestoneEdit() {
    if (!onSaveMilestone || !milestoneDraft || !selectedMilestone) return;
    const cleaned: MilestoneItem = {
      ...selectedMilestone,
      ...milestoneDraft,
      title: milestoneDraft.title.trim() || selectedMilestone.title,
      outcome: milestoneDraft.outcome.trim(),
      exit_criteria: milestoneDraft.exit_criteria.map((s) => s.trim()).filter(Boolean),
      feature_refs: milestoneDraft.feature_refs.map((s) => s.trim()).filter(Boolean)
    };
    onSaveMilestone(cleaned);
    setEditingMilestone(false);
  }

  // Dual-Theme Surface Tokens (0 heavy backdrop-filter!)
  const cardCls = isDay
    ? "pf-kiln-card-day text-[#0f172a]"
    : isNight
      ? "pf-kiln-card-night text-white"
      : "glass-panel text-white";
  const dividerCls = isDay ? "border-[#0f172a]/[0.075]" : "border-white/[0.075]";
  const headingCls = isDay ? "text-[#0f172a]" : "text-white";
  const mutedCls = isDay ? "text-[#475569]" : "text-slate-400";
  const subtleCls = isDay ? "text-[#64748b]" : "text-slate-500";
  const editFieldCls = isDay
    ? "w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs text-[#0f172a] placeholder-slate-400 outline-none focus:border-[#2563eb] focus:bg-white"
    : "w-full rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-white/35 focus:bg-white/[0.07]";

  return (
    <div className="space-y-4">
      {/* Compact Hairline Toolbar */}
      <div className={`flex flex-wrap items-center justify-between gap-3 rounded-[20px] px-4 py-3 ${cardCls}`}>
        <div className="flex flex-wrap items-center gap-3">
          <div
            className={`inline-flex rounded-full border p-0.5 ${
              isDay ? "border-slate-200 bg-slate-100/90" : "border-white/12 bg-white/[0.04]"
            }`}
          >
            <button
              type="button"
              onClick={() => setViewMode("graph")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs transition ${
                viewMode === "graph"
                  ? isDay
                    ? "bg-white font-semibold text-[#0f172a] shadow-xs"
                    : "bg-white font-semibold text-[#090b10]"
                  : mutedCls
              }`}
            >
              <Network className="h-3.5 w-3.5" />
              <span>Node Graph</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("timeline")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs transition ${
                viewMode === "timeline"
                  ? isDay
                    ? "bg-white font-semibold text-[#0f172a] shadow-xs"
                    : "bg-white font-semibold text-[#090b10]"
                  : mutedCls
              }`}
            >
              <List className="h-3.5 w-3.5" />
              <span>Timeline</span>
            </button>
          </div>

          <span className={`text-xs ${mutedCls}`}>
            Klik node <strong className={headingCls}>Milestone</strong> atau{" "}
            <strong className={headingCls}>Fitur</strong> untuk inspeksi &amp; edit spesifikasi.
          </span>
        </div>

        <div className={`flex items-center gap-2 font-mono text-[11px] ${mutedCls}`}>
          <span
            className={`rounded-full border px-2.5 py-0.5 ${
              isDay ? "border-slate-200 bg-slate-50" : "border-white/10 bg-white/[0.04]"
            }`}
          >
            {roadmap.milestones.length} Milestone
          </span>
          <span
            className={`rounded-full border px-2.5 py-0.5 ${
              isDay ? "border-slate-200 bg-slate-50" : "border-white/10 bg-white/[0.04]"
            }`}
          >
            {prd?.features.length || 0} Fitur
          </span>
          <span
            className={`rounded-full border px-2.5 py-0.5 font-medium ${
              isDay
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-emerald-400/25 bg-emerald-500/12 text-emerald-300"
            }`}
          >
            {totalDone}/{tasks.length} Task selesai
          </span>
        </div>
      </div>

      {/* Main Knotwire / Cables Graph Canvas OR Timeline View */}
      {viewMode === "graph" ? (
        <div
          className={`relative h-[440px] w-full overflow-hidden rounded-[22px] border sm:h-[520px] lg:h-[560px] ${
            isDay
              ? "pf-flow-day border-[#0f172a]/[0.09] bg-[#f8fbff] shadow-[0_8px_28px_rgba(15,45,110,0.06)]"
              : "border-white/[0.09] bg-[#070a0f] shadow-[0_20px_54px_rgba(0,0,0,0.58)]"
          }`}
        >
          {/* Knotwire Dual-Corner Soft Ambient Mist (0 CSS blur filter -> 60 FPS!) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background: isDay
                ? "radial-gradient(ellipse 38% 42% at 88% 12%, rgba(59,130,246,0.10), transparent 72%), radial-gradient(ellipse 36% 42% at 12% 88%, rgba(16,185,129,0.08), transparent 72%)"
                : "radial-gradient(ellipse 38% 42% at 88% 12%, rgba(52,211,153,0.10), transparent 72%), radial-gradient(ellipse 36% 42% at 12% 88%, rgba(52,211,153,0.08), transparent 72%)"
            }}
          />

          <ReactFlow
            colorMode={isDay ? "light" : "dark"}
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={NODE_TYPES}
            fitView
            fitViewOptions={{ padding: 0.2 }}
            minZoom={0.4}
            maxZoom={1.6}
            nodesDraggable={false}
            nodesConnectable={false}
            proOptions={{ hideAttribution: true }}
            onNodeClick={(_evt, node) => {
              const d = node.data as RoadmapFlowNodeData;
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
              size={1.25}
              color={isDay ? "rgba(15, 23, 42, 0.16)" : "rgba(255, 255, 255, 0.15)"}
            />
            <Controls showInteractive={false} />
          </ReactFlow>

          {/* Floating Bottom-Center Knotwire Legend & Live Status Dock */}
          <div
            className={`pointer-events-none absolute bottom-3.5 left-1/2 hidden -translate-x-1/2 items-center gap-3.5 rounded-full border px-4 py-1.5 font-mono text-[10.5px] sm:flex ${
              isDay
                ? "border-slate-200/90 bg-white/95 text-[#475569] shadow-[0_8px_24px_rgba(15,45,110,0.10)]"
                : "border-white/12 bg-[#0d1118]/95 text-slate-300 shadow-[0_12px_32px_rgba(0,0,0,0.55)]"
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`h-2 w-2 rounded-full ${isDay ? "bg-[#2563eb]" : "bg-emerald-400"}`}
              />
              Root Proyek
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3.5 rounded-full bg-current opacity-60" />
              Kabel Milestone
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0 w-3.5 border-t border-dashed border-current opacity-70" />
              Sub-Node Fitur
            </span>
          </div>
        </div>
      ) : (
        /* Dual-Theme Kiln Timeline View */
        <div className="space-y-3">
          {roadmap.milestones
            .slice()
            .sort((a, b) => a.order - b.order)
            .map((m) => {
              const mTasks = tasks.filter(
                (t) => t.milestone_ref.toLowerCase() === m.id.toLowerCase()
              );
              const mDone = mTasks.filter((t) => t.status === "selesai").length;
              const mAllDone = mTasks.length > 0 && mDone === mTasks.length;
              return (
                <div
                  key={m.id}
                  onClick={() => setSelection({ kind: "milestone", milestoneId: m.id })}
                  className={`cursor-pointer rounded-[22px] p-5 transition ${cardCls} ${
                    isDay ? "hover:border-blue-300" : "hover:border-white/24"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                          isDay
                            ? "border-blue-200 bg-blue-50 text-[#1d4ed8]"
                            : "border-emerald-400/30 bg-emerald-500/12 text-emerald-300"
                        }`}
                      >
                        {m.id}
                      </span>
                      <h3 className={`font-display text-sm font-bold ${headingCls}`}>{m.title}</h3>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-[11px]">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 ${
                          isDay
                            ? "border-slate-200 bg-slate-50 text-[#475569]"
                            : "border-white/10 bg-white/[0.04] text-slate-300"
                        }`}
                      >
                        Effort {m.effort}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-semibold ${
                          mAllDone
                            ? isDay
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-emerald-500/20 text-emerald-300"
                            : isDay
                              ? "bg-slate-100 text-[#0f172a]"
                              : "bg-white/[0.08] text-white"
                        }`}
                      >
                        {mDone}/{mTasks.length} task
                      </span>
                    </div>
                  </div>

                  {m.outcome && <p className={`mt-2 text-xs leading-relaxed ${mutedCls}`}>{m.outcome}</p>}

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
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                            isDay
                              ? "border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100"
                              : "border-emerald-400/25 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20"
                          }`}
                        >
                          <Sparkles className="h-2.5 w-2.5" />
                          <span>{fr}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {m.exit_criteria.length > 0 && (
                    <ul className={`mt-3 space-y-1 border-t pt-3 text-xs ${dividerCls}`}>
                      {m.exit_criteria.map((ec, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <CheckCircle2
                            className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                              isDay ? "text-emerald-600" : "text-emerald-400"
                            }`}
                          />
                          <span className={isDay ? "text-[#334155]" : "text-slate-200"}>{ec}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
        </div>
      )}

      {/* Sequencing Notes & Release Plan (100% Zero Content Loss, Dual-Theme Kiln Cards) */}
      {(roadmap.sequencing_notes.length > 0 || roadmap.release_plan.length > 0) && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {roadmap.sequencing_notes.length > 0 && (
            <section className={`overflow-hidden rounded-[22px] ${cardCls}`}>
              <div className={`flex items-center justify-between border-b px-5 py-3.5 ${dividerCls}`}>
                <div className={`flex items-center gap-2 text-xs font-semibold ${headingCls}`}>
                  <GitBranch className={`h-3.5 w-3.5 ${isDay ? "text-[#2563eb]" : "text-emerald-300"}`} />
                  <span>Catatan Urutan Eksekusi</span>
                </div>
                <span className={`font-mono text-[10.5px] ${subtleCls}`}>
                  {roadmap.sequencing_notes.length} catatan
                </span>
              </div>
              <ul className={`divide-y text-xs ${isDay ? "divide-slate-100" : "divide-white/[0.06]"}`}>
                {roadmap.sequencing_notes.map((note, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 px-5 py-3">
                    <span
                      className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                        isDay ? "bg-[#2563eb]" : "bg-emerald-400"
                      }`}
                    />
                    <span className={`leading-relaxed ${mutedCls}`}>{note}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {roadmap.release_plan.length > 0 && (
            <section className={`overflow-hidden rounded-[22px] ${cardCls}`}>
              <div className={`flex items-center justify-between border-b px-5 py-3.5 ${dividerCls}`}>
                <div className={`flex items-center gap-2 text-xs font-semibold ${headingCls}`}>
                  <Flag className={`h-3.5 w-3.5 ${isDay ? "text-[#2563eb]" : "text-emerald-300"}`} />
                  <span>Rencana Rilis Bertahap</span>
                </div>
                <span className={`font-mono text-[10.5px] ${subtleCls}`}>
                  {roadmap.release_plan.length} rilis
                </span>
              </div>
              <div className={`divide-y text-xs ${isDay ? "divide-slate-100" : "divide-white/[0.06]"}`}>
                {roadmap.release_plan.map((rp, idx) => (
                  <div key={idx} className="flex items-start gap-3 px-5 py-3">
                    <span
                      className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-[10.5px] font-semibold ${
                        isDay
                          ? "bg-blue-50 text-[#1d4ed8]"
                          : "bg-emerald-500/12 text-emerald-300"
                      }`}
                    >
                      {rp.milestone_ref}
                    </span>
                    <span className={`leading-relaxed ${isDay ? "text-[#334155]" : "text-slate-200"}`}>
                      {rp.what_ships}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Dual-Theme Feature / Milestone Spec Side Drawer (+ Edit Milestone Manual) */}
      {(selectedFeature || selectedMilestone) && (
        <div
          className={`fixed inset-0 z-50 flex justify-end ${
            isDay ? "bg-[#0b152c]/40" : "bg-black/68"
          }`}
          onClick={() => setSelection(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Spesifikasi Roadmap"
            className={`flex h-full w-[min(480px,94vw)] flex-col overflow-hidden border-l shadow-2xl ${
              isDay
                ? "border-slate-200 bg-white text-[#0f172a]"
                : "border-white/12 bg-[#0d1018] text-white"
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className={`flex items-start justify-between gap-3 border-b p-5 ${dividerCls}`}>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-md px-2 py-0.5 font-mono text-[10.5px] font-semibold ${
                      isDay
                        ? "bg-blue-50 text-[#1d4ed8]"
                        : "bg-emerald-500/15 text-emerald-300"
                    }`}
                  >
                    {selectedFeature ? selectedFeature.id || "FITUR" : selectedMilestone?.id}
                  </span>
                  {selectedFeature && (
                    <span
                      className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                        isDay
                          ? "border-slate-200 bg-slate-50 text-[#475569]"
                          : "border-white/10 bg-white/[0.05] text-slate-300"
                      }`}
                    >
                      {selectedFeature.phase} · {selectedFeature.priority}
                    </span>
                  )}
                  {selectedMilestone && (
                    <span
                      className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                        isDay
                          ? "border-slate-200 bg-slate-50 text-[#475569]"
                          : "border-white/10 bg-white/[0.05] text-slate-300"
                      }`}
                    >
                      Effort {selectedMilestone.effort}
                    </span>
                  )}
                </div>
                <h3 className={`font-display mt-2 text-base font-bold ${headingCls}`}>
                  {selectedFeature ? selectedFeature.name : selectedMilestone?.title}
                </h3>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {selectedMilestone && onSaveMilestone && !editingMilestone && (
                  <button
                    type="button"
                    onClick={() => {
                      setMilestoneDraft(selectedMilestone);
                      setEditingMilestone(true);
                    }}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      isDay
                        ? "border-slate-200 bg-white text-[#334155] hover:bg-slate-50 hover:text-[#0f172a]"
                        : "border-white/14 bg-white/[0.06] text-slate-200 hover:bg-white/12 hover:text-white"
                    }`}
                  >
                    <Pencil className="h-3 w-3" />
                    <span>Edit Milestone</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelection(null)}
                  aria-label="Tutup spesifikasi roadmap"
                  className={`rounded-lg p-1.5 transition ${
                    isDay
                      ? "text-slate-500 hover:bg-slate-100 hover:text-[#0f172a]"
                      : "text-slate-400 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
              {selectedFeature && (
                <>
                  {(selectedFeature.summary || selectedFeature.goal) && (
                    <div className="space-y-2">
                      {selectedFeature.summary && (
                        <p className={`leading-relaxed ${isDay ? "text-[#334155]" : "text-slate-200"}`}>
                          {selectedFeature.summary}
                        </p>
                      )}
                      {selectedFeature.goal && selectedFeature.goal !== selectedFeature.summary && (
                        <div
                          className={`rounded-xl border p-3.5 ${
                            isDay
                              ? "border-blue-200 bg-blue-50/80 text-[#0f172a]"
                              : "border-emerald-400/25 bg-emerald-500/10 text-white"
                          }`}
                        >
                          <span
                            className={`block font-mono text-[10px] uppercase ${
                              isDay ? "text-[#1d4ed8]" : "text-emerald-300"
                            }`}
                          >
                            Tujuan Fitur
                          </span>
                          <p className="mt-1">{selectedFeature.goal}</p>
                        </div>
                      )}
                    </div>
                  )}

                  {selectedFeature.done_when.length > 0 && (
                    <div>
                      <h4
                        className={`mb-2 font-mono text-[10.5px] uppercase tracking-wider ${
                          isDay ? "text-emerald-700" : "text-emerald-300"
                        }`}
                      >
                        Selesai Bila (Done When)
                      </h4>
                      <ul className="space-y-1.5">
                        {selectedFeature.done_when.map((dw, i) => (
                          <li
                            key={i}
                            className={`flex items-start gap-2 rounded-xl border px-3 py-2 ${
                              isDay
                                ? "border-slate-200 bg-slate-50/70 text-[#1e293b]"
                                : "border-white/8 bg-white/[0.025] text-slate-200"
                            }`}
                          >
                            <CheckCircle2
                              className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                                isDay ? "text-emerald-600" : "text-emerald-400"
                              }`}
                            />
                            <span>{dw}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {selectedFeature.sub_features.length > 0 && (
                    <div>
                      <h4 className={`mb-2 font-mono text-[10.5px] uppercase tracking-wider ${subtleCls}`}>
                        Sub-Fitur ({selectedFeature.sub_features.length})
                      </h4>
                      <div className="space-y-1.5">
                        {selectedFeature.sub_features.map((sf, i) => {
                          const name = typeof sf === "string" ? sf : sf.name;
                          const desc = typeof sf === "string" ? "" : sf.description;
                          return (
                            <div
                              key={i}
                              className={`rounded-xl border px-3 py-2.5 ${
                                isDay ? "border-slate-200 bg-slate-50/70" : "border-white/10 bg-white/[0.03]"
                              }`}
                            >
                              <strong className={headingCls}>{name}</strong>
                              {desc && <p className={`mt-0.5 ${mutedCls}`}>{desc}</p>}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {selectedApis.length > 0 && (
                    <div>
                      <h4 className={`mb-2 font-mono text-[10.5px] uppercase tracking-wider ${subtleCls}`}>
                        API Terkait
                      </h4>
                      <div className="space-y-1.5">
                        {selectedApis.map((api, i) => (
                          <div
                            key={i}
                            className={`flex items-center gap-2 rounded-xl border px-3 py-2 font-mono text-[11px] ${
                              isDay
                                ? "border-slate-200 bg-slate-50 text-[#0f172a]"
                                : "border-white/10 bg-black/35 text-white"
                            }`}
                          >
                            <span
                              className={`font-semibold ${
                                isDay ? "text-[#2563eb]" : "text-emerald-300"
                              }`}
                            >
                              {api.method}
                            </span>
                            <span className="truncate">{api.path}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              {selectedMilestone && editingMilestone && milestoneDraft ? (
                /* Inline Manual Milestone Edit Form */
                <div className="space-y-4">
                  <div
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 ${
                      isDay
                        ? "border-blue-200 bg-blue-50/90 text-[#0f172a]"
                        : "border-white/15 bg-white/[0.05] text-white"
                    }`}
                  >
                    <span className="text-xs font-medium">Mode Edit Milestone Manual</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setMilestoneDraft(selectedMilestone);
                          setEditingMilestone(false);
                        }}
                        className={`rounded-full border px-3 py-1 text-[11px] font-medium ${
                          isDay
                            ? "border-slate-200 bg-white text-[#334155]"
                            : "border-white/15 bg-white/[0.06] text-slate-200"
                        }`}
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        onClick={handleCommitMilestoneEdit}
                        className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold ${
                          isDay
                            ? "bg-[#2563eb] text-white hover:bg-[#1d4ed8]"
                            : "bg-white text-[#090b10] hover:bg-slate-100"
                        }`}
                      >
                        <Check className="h-3 w-3" />
                        <span>Simpan</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                    <label className="block sm:col-span-3">
                      <span className={`mb-1 block font-mono text-[10px] uppercase ${subtleCls}`}>
                        Judul Milestone
                      </span>
                      <input
                        type="text"
                        value={milestoneDraft.title}
                        onChange={(e) => setMilestoneDraft({ ...milestoneDraft, title: e.target.value })}
                        className={editFieldCls}
                      />
                    </label>
                    <label className="block">
                      <span className={`mb-1 block font-mono text-[10px] uppercase ${subtleCls}`}>
                        Effort
                      </span>
                      <select
                        value={milestoneDraft.effort}
                        onChange={(e) =>
                          setMilestoneDraft({
                            ...milestoneDraft,
                            effort: e.target.value as MilestoneItem["effort"]
                          })
                        }
                        className={editFieldCls}
                      >
                        <option value="S">S</option>
                        <option value="M">M</option>
                        <option value="L">L</option>
                      </select>
                    </label>
                  </div>

                  <label className="block">
                    <span className={`mb-1 block font-mono text-[10px] uppercase ${subtleCls}`}>
                      Outcome Milestone
                    </span>
                    <textarea
                      rows={3}
                      value={milestoneDraft.outcome}
                      onChange={(e) => setMilestoneDraft({ ...milestoneDraft, outcome: e.target.value })}
                      className={editFieldCls}
                    />
                  </label>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className={`font-mono text-[10px] uppercase ${subtleCls}`}>Exit Criteria</span>
                      <button
                        type="button"
                        onClick={() =>
                          setMilestoneDraft({
                            ...milestoneDraft,
                            exit_criteria: [...milestoneDraft.exit_criteria, ""]
                          })
                        }
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] ${
                          isDay ? "border-slate-200 text-[#334155]" : "border-white/14 text-slate-300"
                        }`}
                      >
                        <Plus className="h-3 w-3" />
                        <span>Tambah kriteria</span>
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {milestoneDraft.exit_criteria.map((ec, idx) => (
                        <div key={idx} className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={ec}
                            onChange={(e) => {
                              const next = [...milestoneDraft.exit_criteria];
                              next[idx] = e.target.value;
                              setMilestoneDraft({ ...milestoneDraft, exit_criteria: next });
                            }}
                            className={editFieldCls}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setMilestoneDraft({
                                ...milestoneDraft,
                                exit_criteria: milestoneDraft.exit_criteria.filter((_, i) => i !== idx)
                              })
                            }
                            aria-label="Hapus exit criteria"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className={`font-mono text-[10px] uppercase ${subtleCls}`}>
                        Fitur di Milestone Ini
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setMilestoneDraft({
                            ...milestoneDraft,
                            feature_refs: [...milestoneDraft.feature_refs, ""]
                          })
                        }
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] ${
                          isDay ? "border-slate-200 text-[#334155]" : "border-white/14 text-slate-300"
                        }`}
                      >
                        <Plus className="h-3 w-3" />
                        <span>Tambah fitur</span>
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {milestoneDraft.feature_refs.map((fr, idx) => (
                        <div key={idx} className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={fr}
                            onChange={(e) => {
                              const next = [...milestoneDraft.feature_refs];
                              next[idx] = e.target.value;
                              setMilestoneDraft({ ...milestoneDraft, feature_refs: next });
                            }}
                            className={editFieldCls}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setMilestoneDraft({
                                ...milestoneDraft,
                                feature_refs: milestoneDraft.feature_refs.filter((_, i) => i !== idx)
                              })
                            }
                            aria-label="Hapus fitur"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                selectedMilestone && (
                  <>
                    {selectedMilestone.outcome && (
                      <div
                        className={`rounded-xl border p-3.5 ${
                          isDay
                            ? "border-blue-200 bg-blue-50/80 text-[#0f172a]"
                            : "border-emerald-400/25 bg-emerald-500/10 text-slate-100"
                        }`}
                      >
                        <span
                          className={`block font-mono text-[10px] uppercase ${
                            isDay ? "text-[#1d4ed8]" : "text-emerald-300"
                          }`}
                        >
                          Outcome Milestone
                        </span>
                        <p className="mt-1 leading-relaxed">{selectedMilestone.outcome}</p>
                      </div>
                    )}

                    {selectedMilestone.exit_criteria.length > 0 && (
                      <div>
                        <h4
                          className={`mb-2 font-mono text-[10.5px] uppercase tracking-wider ${
                            isDay ? "text-emerald-700" : "text-emerald-300"
                          }`}
                        >
                          Exit Criteria
                        </h4>
                        <ul className="space-y-1.5">
                          {selectedMilestone.exit_criteria.map((ec, i) => (
                            <li
                              key={i}
                              className={`flex items-start gap-2 rounded-xl border px-3 py-2 ${
                                isDay
                                  ? "border-slate-200 bg-slate-50/70 text-[#1e293b]"
                                  : "border-white/8 bg-white/[0.025] text-slate-200"
                              }`}
                            >
                              <CheckCircle2
                                className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                                  isDay ? "text-emerald-600" : "text-emerald-400"
                                }`}
                              />
                              <span>{ec}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {selectedMilestone.feature_refs.length > 0 && (
                      <div>
                        <h4 className={`mb-2 font-mono text-[10.5px] uppercase tracking-wider ${subtleCls}`}>
                          Fitur di Milestone Ini
                        </h4>
                        <div className="flex flex-wrap gap-1.5">
                          {selectedMilestone.feature_refs.map((fr, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => setSelection({ kind: "feature", featureName: fr })}
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                                isDay
                                  ? "border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100"
                                  : "border-emerald-400/30 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/25"
                              }`}
                            >
                              <Layers className="h-3 w-3" />
                              <span>{fr}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )
              )}

              {/* Linked Tasks */}
              <div>
                <h4 className={`mb-2 font-mono text-[10.5px] uppercase tracking-wider ${subtleCls}`}>
                  Daftar Task Terkait ({selectedTasks.length})
                </h4>
                {selectedTasks.length === 0 ? (
                  <p
                    className={`rounded-xl border p-3 ${
                      isDay
                        ? "border-slate-200 bg-slate-50 text-slate-500"
                        : "border-white/8 bg-white/[0.02] text-slate-500"
                    }`}
                  >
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
                        className={`flex w-full items-start justify-between gap-2 rounded-xl border p-3 text-left transition ${
                          isDay
                            ? "border-slate-200 bg-slate-50/70 hover:border-blue-300 hover:bg-blue-50/40"
                            : "border-white/10 bg-white/[0.03] hover:border-emerald-400/35 hover:bg-white/[0.06]"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`font-mono text-[11px] font-semibold ${
                                isDay ? "text-[#2563eb]" : "text-emerald-300"
                              }`}
                            >
                              {t.id}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                                isDay
                                  ? "bg-slate-200/70 text-[#475569]"
                                  : "bg-white/[0.08] text-slate-300"
                              }`}
                            >
                              {t.layer}
                            </span>
                          </div>
                          <p className={`mt-1 font-medium ${headingCls}`}>{t.title}</p>
                        </div>
                        <ArrowUpRight className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${subtleCls}`} />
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
});
