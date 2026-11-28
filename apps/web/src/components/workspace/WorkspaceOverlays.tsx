"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Blocks,
  Compass,
  CornerDownLeft,
  FileText,
  Folder,
  GitBranch,
  KeyRound,
  ListChecks,
  MessageSquareText,
  Play,
  Plug,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  User,
  X
} from "lucide-react";
import type { PlanForgeTheme } from "@/lib/theme-context";
import type { StudioSurfaceTone } from "./WorkspaceHeader";

export interface CommandPaletteItem {
  id?: string;
  label: string;
  tag: string;
  run: () => void;
}

function resolveCommandIcon(item: CommandPaletteItem) {
  const lbl = item.label.toLowerCase();
  if (lbl.startsWith("+ new plan")) return Plus;
  if (lbl.includes("brief")) return Compass;
  if (lbl.includes("prd")) return FileText;
  if (lbl.includes("roadmap")) return GitBranch;
  if (lbl.includes("tasks")) return ListChecks;
  if (lbl.includes("health")) return ShieldCheck;
  if (lbl.includes("chat & revisi")) return MessageSquareText;
  if (lbl.includes("connect")) return Plug;
  if (lbl.includes("monitor")) return Activity;
  if (lbl.includes("gates")) return ShieldCheck;
  if (lbl.includes("templates")) return Blocks;
  if (lbl.includes("byok")) return KeyRound;
  if (lbl.includes("web chat")) return MessageSquareText;
  if (item.tag === "Akun") return User;
  if (item.tag === "Sesi") return Folder;
  return Sparkles;
}

const GROUP_META: Array<{ id: string; title: string; match: (it: CommandPaletteItem) => boolean }> = [
  {
    id: "quick",
    title: "Aksi Cepat",
    match: (it) =>
      it.label.startsWith("+ New Plan") || it.tag === "Modal" || it.tag === "Gratis"
  },
  { id: "studio", title: "Plan Studio", match: (it) => it.tag === "Studio" },
  { id: "hub", title: "Workspace Hub", match: (it) => it.tag === "Hub" },
  {
    id: "sessions",
    title: "Sesi Proyek",
    match: (it) => it.tag === "Sesi" && !it.label.startsWith("+ New Plan")
  },
  { id: "account", title: "Akun", match: (it) => it.tag === "Akun" }
];

export function CommandPaletteModal({
  open,
  theme = "night",
  query,
  items,
  onQueryChange,
  onClose
}: {
  open: boolean;
  theme?: PlanForgeTheme;
  query: string;
  items: CommandPaletteItem[];
  onQueryChange: (q: string) => void;
  onClose: () => void;
}) {
  const isDay = theme === "day";
  const [activeIdx, setActiveIdx] = useState(0);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const grouped = useMemo(() => {
    const used = new Set<CommandPaletteItem>();
    const sections: Array<{ id: string; title: string; entries: Array<{ item: CommandPaletteItem; flatIdx: number }> }> = [];
    const flat: CommandPaletteItem[] = [];

    for (const grp of GROUP_META) {
      const matched = items.filter((it) => !used.has(it) && grp.match(it));
      if (!matched.length) continue;
      const entries = matched.map((item) => {
        used.add(item);
        const flatIdx = flat.length;
        flat.push(item);
        return { item, flatIdx };
      });
      sections.push({ id: grp.id, title: grp.title, entries });
    }

    const leftover = items.filter((it) => !used.has(it));
    if (leftover.length) {
      const entries = leftover.map((item) => {
        const flatIdx = flat.length;
        flat.push(item);
        return { item, flatIdx };
      });
      sections.push({ id: "other", title: "Lainnya", entries });
    }
    return { sections, flat };
  }, [items]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const el = itemRefs.current[activeIdx];
    el?.scrollIntoView({ block: "nearest" });
  }, [activeIdx, open]);

  if (!open) return null;

  const total = grouped.flat.length;
  const clampedIdx = total > 0 ? Math.min(activeIdx, total - 1) : 0;

  function runAt(index: number) {
    const target = grouped.flat[index];
    if (!target) return;
    onClose();
    target.run();
  }

  return (
    <div
      className={`fixed inset-0 z-50 flex items-start justify-center p-4 pt-[12vh] ${
        isDay ? "bg-[#0f172a]/35" : "bg-black/75"
      }`}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command Palette"
        className={`w-full max-w-[560px] overflow-hidden rounded-[22px] border shadow-2xl ${
          isDay ? "border-[#0f172a]/[0.10] bg-white" : "border-white/14 bg-[#0c0e14]"
        }`}
        style={{ contain: "layout style" }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            onClose();
          } else if (e.key === "ArrowDown" && total > 0) {
            e.preventDefault();
            setActiveIdx((i) => (i + 1) % total);
          } else if (e.key === "ArrowUp" && total > 0) {
            e.preventDefault();
            setActiveIdx((i) => (i - 1 + total) % total);
          } else if (e.key === "Enter" && total > 0) {
            e.preventDefault();
            runAt(clampedIdx);
          }
        }}
      >
        {/* Search Input Header */}
        <div
          className={`flex items-center gap-2.5 border-b px-4 py-3.5 ${
            isDay ? "border-[#0f172a]/[0.08] text-[#64748b]" : "border-white/[0.09] text-slate-400"
          }`}
        >
          <Search className="h-4 w-4 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Ketik perintah, menu, atau nama sesi..."
            className={`flex-1 border-0 bg-transparent text-sm outline-none ${
              isDay ? "text-[#0f172a] placeholder-[#94a3b8]" : "text-white placeholder-slate-500"
            }`}
          />
          <kbd
            className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] ${
              isDay
                ? "border-[#0f172a]/[0.10] bg-[#f8fafc] text-[#64748b]"
                : "border-white/12 bg-white/[0.04] text-slate-400"
            }`}
          >
            ESC
          </kbd>
        </div>

        {/* Grouped Command List */}
        <div className="max-h-[360px] overflow-y-auto p-2">
          {total === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className={`text-xs font-medium ${isDay ? "text-[#475569]" : "text-slate-400"}`}>
                Tidak ada perintah cocok dengan &ldquo;{query}&rdquo;
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {grouped.sections.map((section) => (
                <div key={section.id}>
                  <div
                    className={`px-2.5 pb-1 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] ${
                      isDay ? "text-[#64748b]" : "text-slate-500"
                    }`}
                  >
                    {section.title}
                  </div>
                  <div className="space-y-0.5">
                    {section.entries.map(({ item, flatIdx }) => {
                      const Icon = resolveCommandIcon(item);
                      const isActive = flatIdx === clampedIdx;
                      return (
                        <button
                          key={item.id || `${item.tag}:${item.label}:${flatIdx}`}
                          ref={(el) => {
                            itemRefs.current[flatIdx] = el;
                          }}
                          type="button"
                          onMouseEnter={() => setActiveIdx(flatIdx)}
                          onClick={() => runAt(flatIdx)}
                          className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                            isActive
                              ? isDay
                                ? "bg-blue-50 font-semibold text-[#1d4ed8]"
                                : "bg-white/[0.09] font-semibold text-white"
                              : isDay
                                ? "text-[#334155] hover:bg-[#f8fafc]"
                                : "text-slate-300 hover:bg-white/[0.04]"
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <span
                              className={`grid h-6 w-6 shrink-0 place-items-center rounded-lg border ${
                                isActive
                                  ? isDay
                                    ? "border-blue-200 bg-white text-[#2563eb]"
                                    : "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
                                  : isDay
                                    ? "border-[#0f172a]/[0.08] bg-[#f8fafc] text-[#64748b]"
                                    : "border-white/10 bg-white/[0.03] text-slate-400"
                              }`}
                            >
                              <Icon className="h-3.5 w-3.5" />
                            </span>
                            <span className="truncate">{item.label}</span>
                          </span>

                          <span className="flex shrink-0 items-center gap-1.5">
                            {isActive && (
                              <CornerDownLeft
                                className={`h-3 w-3 ${isDay ? "text-[#2563eb]" : "text-emerald-300"}`}
                              />
                            )}
                            <span
                              className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] ${
                                isActive
                                  ? isDay
                                    ? "bg-white text-[#1d4ed8]"
                                    : "bg-white/10 text-slate-200"
                                  : isDay
                                    ? "bg-[#f1f5f9] text-[#64748b]"
                                    : "bg-white/[0.04] text-slate-500"
                              }`}
                            >
                              {item.tag}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Keyboard Hint Footer */}
        <div
          className={`flex items-center justify-between border-t px-4 py-2 font-mono text-[10.5px] ${
            isDay
              ? "border-[#0f172a]/[0.07] bg-[#f8fafc] text-[#64748b]"
              : "border-white/[0.08] bg-[#080a0f] text-slate-500"
          }`}
        >
          <div className="flex items-center gap-3">
            <span>↑↓ Pilih</span>
            <span>↵ Buka</span>
            <span>Esc Tutup</span>
          </div>
          <span>{total} perintah</span>
        </div>
      </div>
    </div>
  );
}

const GUIDE_NODES: Array<{
  id: string;
  num: string;
  tag: string;
  title: string;
  meta: string;
  stepGroup: number;
}> = [
  { id: "ide", num: "01", tag: "IDE", title: "New Plan", meta: "BYOK / Web Chat", stepGroup: 0 },
  { id: "discovery", num: "02", tag: "CLARIFY", title: "5x Tanya", meta: "Slide cepat", stepGroup: 1 },
  { id: "studio", num: "03", tag: "STUDIO", title: "PRD & Tasks", meta: "Health v2", stepGroup: 1 },
  { id: "connect", num: "04", tag: "CONNECT", title: "MCP Hub", meta: "1-Klik IDE", stepGroup: 2 },
  { id: "monitor", num: "05", tag: "MONITOR", title: "Live Gates", meta: "worker.mjs", stepGroup: 2 }
];

const GUIDE_STEPS: Array<{
  num: string;
  title: string;
  body: string;
  chips: string[];
}> = [
  {
    num: "01",
    title: "Ide & Jalur Model",
    body: "Tulis ide di New Plan, pilih bahasa ID/EN serta Starter opsional, lalu jalankan via BYOK API Key (0 CORS) atau Mode Web Chat Gratis.",
    chips: ["BYOK Proxy", "Web Chat Gratis", "Starter Blueprint"]
  },
  {
    num: "02",
    title: "Discovery 5x & Plan Studio",
    body: "Jawab 5 klarifikasi slide cepat, lalu tinjau Brief, PRD + API Contract, Roadmap Node-Graph, Tasks Kanban, dan Smart Health v2 secara inline.",
    chips: ["Brief", "PRD", "Roadmap", "Tasks", "Health v2"]
  },
  {
    num: "03",
    title: "Connect MCP & Monitor Gates",
    body: "Hubungkan ke Antigravity, Claude Code, Cursor, atau Codex lewat Connect Hub, kunci aturan di Gates & Prompts, lalu pantau eksekusi di Monitor.",
    chips: ["MCP 1-Klik", "Watchlist", "Full Gates"]
  }
];

function KilnGuideNodeCard({
  node,
  active,
  isDay,
  hasInPort,
  hasOutPort,
  onSelect
}: {
  node: (typeof GUIDE_NODES)[number];
  active: boolean;
  isDay: boolean;
  hasInPort: boolean;
  hasOutPort: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`group relative flex w-full flex-col rounded-2xl border p-2 text-left transition ${
        active
          ? isDay
            ? "border-[#2563eb] bg-white shadow-[0_8px_20px_rgba(37,99,235,0.14)]"
            : "border-white/30 bg-[#141722] shadow-[0_10px_24px_rgba(0,0,0,0.55)]"
          : isDay
            ? "border-[#0f172a]/[0.10] bg-white/95 hover:border-[#2563eb]/50"
            : "border-white/12 bg-[#11131c] hover:border-white/24"
      }`}
    >
      {/* Kiln/Ferro Mini Folder-Sleeve Visual Top */}
      <div className="relative mb-1.5">
        <div
          className={`h-1.5 w-8 rounded-t-md border-x border-t ${
            isDay
              ? "border-[#0f172a]/[0.09] bg-[#e2e8f0]"
              : "border-white/10 bg-white/[0.06]"
          }`}
        />
        <div
          className={`flex items-end justify-between rounded-b-lg rounded-tr-lg border px-2 py-1.5 ${
            active
              ? isDay
                ? "border-blue-200/80 bg-gradient-to-b from-blue-50 to-white"
                : "border-white/18 bg-gradient-to-b from-white/[0.11] to-[#12141c]"
              : isDay
                ? "border-[#0f172a]/[0.08] bg-gradient-to-b from-[#f1f5f9] to-white"
                : "border-white/[0.09] bg-gradient-to-b from-white/[0.06] to-[#0d0f17]"
          }`}
        >
          <span
            className={`font-mono text-[8.5px] font-bold tracking-[0.12em] ${
              active
                ? isDay
                  ? "text-[#1d4ed8]"
                  : "text-white"
                : isDay
                  ? "text-[#475569]"
                  : "text-slate-300"
            }`}
          >
            {node.tag}
          </span>
          <span
            className={`font-mono text-[8.5px] ${
              isDay ? "text-[#94a3b8]" : "text-slate-500"
            }`}
          >
            {node.num}
          </span>
        </div>
      </div>

      {/* Node Footer */}
      <span
        className={`truncate text-[11px] font-bold leading-tight ${
          isDay ? "text-[#0f172a]" : "text-[#f2f2f3]"
        }`}
      >
        {node.title}
      </span>
      <span
        className={`truncate font-mono text-[9.5px] ${
          isDay ? "text-[#64748b]" : "text-slate-400"
        }`}
      >
        {node.meta}
      </span>

      {/* Input / Output Circular Ports */}
      {hasInPort && (
        <span
          aria-hidden="true"
          className={`absolute -left-[5px] top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full border ${
            active
              ? isDay
                ? "border-white bg-[#2563eb] shadow-[0_0_8px_rgba(37,99,235,0.65)]"
                : "border-[#0c0e14] bg-[#f2f2f3] shadow-[0_0_8px_rgba(255,255,255,0.7)]"
              : isDay
                ? "border-[#94a3b8] bg-white"
                : "border-white/30 bg-[#0c0e14]"
          }`}
        />
      )}
      {hasOutPort && (
        <span
          aria-hidden="true"
          className={`absolute -right-[5px] top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full border ${
            active
              ? isDay
                ? "border-white bg-[#2563eb] shadow-[0_0_8px_rgba(37,99,235,0.65)]"
                : "border-[#0c0e14] bg-[#f2f2f3] shadow-[0_0_8px_rgba(255,255,255,0.7)]"
              : isDay
                ? "border-[#94a3b8] bg-white"
                : "border-white/30 bg-[#0c0e14]"
          }`}
        />
      )}
    </button>
  );
}

export function GuideDrawer({
  open,
  theme = "night",
  onClose
}: {
  open: boolean;
  theme?: PlanForgeTheme;
  onClose: () => void;
}) {
  const [activeGroup, setActiveGroup] = useState(1);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  const isDay = theme === "day";

  return (
    <div
      className={`fixed inset-0 z-50 flex justify-end ${
        isDay ? "bg-[#0f172a]/30" : "bg-black/70"
      }`}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Panduan Cepat PlanForge v2"
        className={`flex h-full w-[min(460px,94vw)] flex-col gap-4 overflow-y-auto border-l p-5 shadow-2xl ${
          isDay ? "border-[#0f172a]/[0.10] bg-white" : "border-white/12 bg-[#0a0b10]"
        }`}
        style={{ contain: "layout style" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="flex items-center justify-between gap-2">
          <div>
            <span
              className={`block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] ${
                isDay ? "text-[#2563eb]" : "text-slate-400"
              }`}
            >
              PlanForge v2 · Flow Guide
            </span>
            <h2
              className={`font-display text-base font-bold tracking-[-0.015em] ${
                isDay ? "text-[#0f172a]" : "text-white"
              }`}
            >
              Alur Kerja End-to-End
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panduan"
            className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition ${
              isDay
                ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#64748b] hover:text-[#0f172a]"
                : "border-white/10 bg-white/[0.04] text-slate-400 hover:text-white"
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Kiln / Ferro Static Architectural Node-Graph Canvas */}
        <div
          className={`relative overflow-hidden rounded-2xl border p-3.5 ${
            isDay
              ? "border-[#0f172a]/[0.10] bg-[#f8fafc]"
              : "border-white/10 bg-[#07080c]"
          }`}
        >
          {/* Orthogonal Square Engineering Grid */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage: isDay
                ? "linear-gradient(to right, rgba(15,23,42,0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(15,23,42,0.045) 1px, transparent 1px)"
                : "linear-gradient(to right, rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.035) 1px, transparent 1px)",
              backgroundSize: "22px 22px"
            }}
          />

          {/* Subtle Kiln Ambient Specular Column */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background: isDay
                ? "radial-gradient(ellipse 65% 55% at 50% 45%, rgba(37,99,235,0.07), transparent 72%)"
                : "radial-gradient(ellipse 60% 60% at 50% 45%, rgba(255,255,255,0.06), transparent 72%)"
            }}
          />

          {/* 3-Column Staggered DAG + Smooth SVG Cubic Bezier S-Curves */}
          <div className="relative z-10">
            <svg
              aria-hidden="true"
              viewBox="0 0 380 184"
              fill="none"
              className="pointer-events-none absolute inset-0 h-full w-full"
              preserveAspectRatio="none"
            >
              {/* Ide (top-left) -> Studio (center) */}
              <path
                d="M 106 42 C 132 42, 122 92, 140 92"
                stroke={isDay ? "rgba(37,99,235,0.45)" : "rgba(242,242,243,0.32)"}
                strokeWidth="1.25"
                strokeDasharray="3 3"
              />
              {/* Discovery (bottom-left) -> Studio (center) [Energized primary cable] */}
              <path
                d="M 106 142 C 132 142, 122 92, 140 92"
                stroke={isDay ? "#2563eb" : "#f2f2f3"}
                strokeWidth="1.6"
              />
              {/* Studio (center) -> Connect (top-right) [Energized primary cable] */}
              <path
                d="M 240 92 C 258 92, 248 42, 274 42"
                stroke={isDay ? "#2563eb" : "#f2f2f3"}
                strokeWidth="1.6"
              />
              {/* Studio (center) -> Monitor (bottom-right) */}
              <path
                d="M 240 92 C 258 92, 248 142, 274 142"
                stroke={isDay ? "rgba(37,99,235,0.45)" : "rgba(242,242,243,0.32)"}
                strokeWidth="1.25"
                strokeDasharray="3 3"
              />
            </svg>

            <div className="grid grid-cols-3 items-center gap-4">
              {/* Left Column: 01 Ide + 02 Discovery */}
              <div className="space-y-4">
                <KilnGuideNodeCard
                  node={GUIDE_NODES[0]}
                  active={activeGroup === 0}
                  isDay={isDay}
                  hasInPort={false}
                  hasOutPort
                  onSelect={() => setActiveGroup(0)}
                />
                <KilnGuideNodeCard
                  node={GUIDE_NODES[1]}
                  active={activeGroup === 1}
                  isDay={isDay}
                  hasInPort={false}
                  hasOutPort
                  onSelect={() => setActiveGroup(1)}
                />
              </div>

              {/* Center Column: 03 Studio */}
              <div>
                <KilnGuideNodeCard
                  node={GUIDE_NODES[2]}
                  active={activeGroup === 1}
                  isDay={isDay}
                  hasInPort
                  hasOutPort
                  onSelect={() => setActiveGroup(1)}
                />
              </div>

              {/* Right Column: 04 Connect + 05 Monitor */}
              <div className="space-y-4">
                <KilnGuideNodeCard
                  node={GUIDE_NODES[3]}
                  active={activeGroup === 2}
                  isDay={isDay}
                  hasInPort
                  hasOutPort={false}
                  onSelect={() => setActiveGroup(2)}
                />
                <KilnGuideNodeCard
                  node={GUIDE_NODES[4]}
                  active={activeGroup === 2}
                  isDay={isDay}
                  hasInPort
                  hasOutPort={false}
                  onSelect={() => setActiveGroup(2)}
                />
              </div>
            </div>
          </div>

          {/* Kiln Precision Tick-Ruler Footer Bar */}
          <div
            className={`relative z-10 mt-3.5 flex items-center justify-between gap-2 border-t pt-2.5 ${
              isDay ? "border-[#0f172a]/[0.08]" : "border-white/[0.08]"
            }`}
          >
            <span
              className={`font-mono text-[9.5px] font-semibold uppercase tracking-wider ${
                isDay ? "text-[#475569]" : "text-slate-400"
              }`}
            >
              Flow · 5 Node Aktif
            </span>
            <div className="flex items-end gap-[3px]" aria-hidden="true">
              {Array.from({ length: 24 }).map((_, i) => {
                const isMajor = i % 6 === 0;
                const lit = i <= (activeGroup + 1) * 7;
                return (
                  <span
                    key={i}
                    className={`w-px rounded-full transition-colors ${
                      isMajor ? "h-2.5" : "h-1.5"
                    } ${
                      lit
                        ? isDay
                          ? "bg-[#2563eb]"
                          : "bg-[#f2f2f3]"
                        : isDay
                          ? "bg-[#cbd5e1]"
                          : "bg-white/15"
                    }`}
                  />
                );
              })}
            </div>
            <span
              className={`font-mono text-[9.5px] font-semibold ${
                isDay ? "text-[#2563eb]" : "text-emerald-300"
              }`}
            >
              100% Terkunci
            </span>
          </div>
        </div>

        {/* Concise Step Explanation Cards Below Graph */}
        <div className="space-y-2.5">
          {GUIDE_STEPS.map((step, idx) => {
            const focused = activeGroup === idx;
            return (
              <button
                key={step.num}
                type="button"
                onClick={() => setActiveGroup(idx)}
                className={`w-full rounded-2xl border p-3.5 text-left transition ${
                  focused
                    ? isDay
                      ? "border-[#2563eb]/45 bg-blue-50/55"
                      : "border-white/22 bg-white/[0.055]"
                    : isDay
                      ? "border-[#0f172a]/[0.08] bg-[#f8fafc] hover:border-[#0f172a]/16"
                      : "border-white/[0.08] bg-white/[0.025] hover:border-white/16"
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                      focused
                        ? isDay
                          ? "bg-[#2563eb] text-white"
                          : "bg-white text-[#090b10]"
                        : isDay
                          ? "bg-white text-[#475569] ring-1 ring-[#0f172a]/[0.08]"
                          : "bg-white/[0.06] text-slate-300"
                    }`}
                  >
                    {step.num}
                  </span>
                  <strong
                    className={`text-xs font-bold ${isDay ? "text-[#0f172a]" : "text-white"}`}
                  >
                    {step.title}
                  </strong>
                </div>
                <p
                  className={`mt-1.5 text-[11.5px] leading-relaxed ${
                    isDay ? "text-[#475569]" : "text-slate-400"
                  }`}
                >
                  {step.body}
                </p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {step.chips.map((c) => (
                    <span
                      key={c}
                      className={`rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] ${
                        isDay
                          ? "border-[#0f172a]/[0.08] bg-white text-[#475569]"
                          : "border-white/10 bg-white/[0.03] text-slate-400"
                      }`}
                    >
                      {c}
                    </span>
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function EmptyStageView({
  label,
  desc,
  surfaceTone = "night",
  onRun,
  onPickModel
}: {
  label: string;
  desc: string;
  surfaceTone?: StudioSurfaceTone;
  onRun: () => void;
  onPickModel: () => void;
}) {
  const isDay = surfaceTone === "day";
  const isNight = surfaceTone === "night";
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-12 text-center">
      <div
        className={`mb-3.5 grid h-12 w-12 place-items-center rounded-2xl border ${
          isDay
            ? "border-blue-200 bg-blue-50 text-[#2563eb]"
            : isNight
              ? "border-white/15 bg-white/[0.06] text-white"
              : "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]"
        }`}
      >
        <Sparkles className="h-5 w-5" />
      </div>
      <h2 className={`font-display text-base font-bold ${isDay ? "text-[#0f172a]" : "text-white"}`}>
        {label}
      </h2>
      <p className={`mt-1.5 text-xs leading-relaxed ${isDay ? "text-[#64748b]" : "text-slate-400"}`}>
        {desc}
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={onRun}
          className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition ${
            isDay
              ? "bg-[#0f172a] text-white shadow-sm hover:bg-[#1e293b]"
              : "bg-white text-[#090b10] shadow-[0_6px_20px_rgba(255,255,255,0.14)] hover:bg-slate-100"
          }`}
        >
          <Play className="h-3.5 w-3.5" />
          <span>Mulai bangun rencana</span>
        </button>
        <button
          type="button"
          onClick={onPickModel}
          className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-medium transition ${
            isDay
              ? "border-slate-200 bg-white text-[#334155] hover:bg-slate-50 hover:text-[#0f172a]"
              : "border-white/14 bg-white/[0.06] text-slate-200 hover:bg-white/12 hover:text-white"
          }`}
        >
          <KeyRound className="h-3.5 w-3.5" />
          <span>Atur model tahap ini</span>
        </button>
      </div>
    </div>
  );
}
