"use client";

import { useEffect, useRef, useState } from "react";
import {
  Activity,
  Blocks,
  ChevronLeft,
  ChevronRight,
  FileText,
  HelpCircle,
  KeyRound,
  LogIn,
  LogOut,
  Moon,
  Plug,
  Plus,
  Search,
  ShieldCheck,
  Sun,
  User,
  X
} from "lucide-react";
import { PROVIDERS } from "@/lib/ai/providers";
import type { PlanForgeTheme } from "@/lib/theme-context";
import type { AuthUser, ByokConfig, NavSection, SessionSummary } from "./types";

interface SidebarProps {
  collapsed: boolean;
  mobileOpen: boolean;
  nav: NavSection;
  theme?: PlanForgeTheme;
  onToggleTheme?: () => void;
  user: AuthUser | null;
  sessions: SessionSummary[];
  activePlanId: string | null;
  activeTaskCount: number;
  activeDoneTaskCount?: number;
  byok: ByokConfig;
  running: boolean;
  onCollapse: () => void;
  onCloseMobile: () => void;
  onOpenCmdk: () => void;
  onNewPlan: () => void;
  onNavigate: (dest: NavSection) => void;
  onSelectSession: (id: string) => void;
  onDeleteSession: (id: string) => void;
  onOpenByok: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
  onOpenGuide: () => void;
}

export function Sidebar({
  collapsed,
  mobileOpen,
  nav,
  theme = "day",
  onToggleTheme,
  user,
  sessions,
  activePlanId,
  activeTaskCount,
  activeDoneTaskCount = 0,
  byok,
  running,
  onCollapse,
  onCloseMobile,
  onOpenCmdk,
  onNewPlan,
  onNavigate,
  onSelectSession,
  onDeleteSession,
  onOpenByok,
  onOpenAuth,
  onLogout,
  onOpenGuide
}: SidebarProps) {
  const [accountOpen, setAccountOpen] = useState(false);
  const popRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!accountOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    };
    document.addEventListener("click", onDocClick);
    return () => document.removeEventListener("click", onDocClick);
  }, [accountOpen]);

  // Adapt glass tone smoothly to active dual-theme (Day Sky, Night Aurora Obsidian, or Day Twilight inside Studio/Hubs)
  const isNight = theme === "night";
  const isDay = !isNight && nav === "home";
  const rail = collapsed && !mobileOpen;

  const prof = PROVIDERS[byok.provider];
  const hasKeyOrFree =
    byok.provider === "demo" ||
    !prof.needsKey ||
    Boolean(byok.apiKey.trim()) ||
    Boolean(byok.savedKeyHints[byok.provider]);
  const byokDotColor =
    byok.provider === "demo" || (hasKeyOrFree && byok.verified)
      ? "bg-emerald-500"
      : "bg-amber-400";
  const byokPillLabel =
    byok.provider === "demo"
      ? "Demo"
      : hasKeyOrFree
        ? prof.label.split(" ")[0]
        : "Atur";

  const studioBadge =
    activeTaskCount > 0 && activeDoneTaskCount > 0
      ? `${activeDoneTaskCount}/${activeTaskCount}`
      : `${activeTaskCount}`;
  const studioAllDone = activeTaskCount > 0 && activeDoneTaskCount >= activeTaskCount;

  const navItems: Array<{
    key: NavSection;
    label: string;
    icon: typeof FileText;
    badge?: string;
    badgeDone?: boolean;
  }> = [
    { key: "home", label: "New Plan", icon: Plus },
    { key: "studio", label: "Plan Studio", icon: FileText, badge: studioBadge, badgeDone: studioAllDone },
    { key: "connect", label: "Connect", icon: Plug, badge: "MCP" },
    { key: "monitor", label: "Monitor", icon: Activity, badge: "Live" },
    { key: "gates", label: "Gates & Prompts", icon: ShieldCheck },
    { key: "templates", label: "Templates", icon: Blocks, badge: "5" }
  ];

  // Semantic tone tokens derived from Dual-Theme (Day Sky vs Night Aurora Obsidian)
  const surfaceCls = isDay
    ? "pf-sidebar-day text-[#0f172a]"
    : isNight
      ? "pf-sidebar-night text-[#f8fafc]"
      : "pf-sidebar-twilight text-[#f1f5f9]";
  const dividerCls = isDay
    ? "border-[#1e3a8a]/[0.09]"
    : isNight
      ? "border-white/[0.08]"
      : "border-white/[0.09]";
  const sectionLabelCls = isDay
    ? "text-[#3b5582]/75"
    : isNight
      ? "text-slate-400/75"
      : "text-[#8ba3cb]/75";
  const itemIdleCls = isDay
    ? "text-[#1e293b]/85 hover:bg-white/55 hover:text-[#0f172a]"
    : isNight
      ? "text-slate-300 hover:bg-white/[0.07] hover:text-white"
      : "text-[#cbd5e1] hover:bg-white/[0.06] hover:text-white";
  const iconIdleCls = isDay ? "text-[#335185]" : isNight ? "text-slate-400" : "text-[#8ea5cc]";
  const searchCls = isDay
    ? "border-white/80 bg-white/55 text-[#475569] hover:bg-white/80 hover:text-[#0f172a] shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]"
    : isNight
      ? "border-white/[0.11] bg-white/[0.05] text-slate-400 hover:border-white/24 hover:bg-white/[0.09] hover:text-white"
      : "border-white/12 bg-white/[0.06] text-[#94a3b8] hover:border-white/20 hover:bg-white/10 hover:text-white";
  const activeBarCls = isNight
    ? "bg-gradient-to-r from-white/[0.18] via-white/[0.11] to-white/[0.04] border-l-[3px] border-white text-white font-medium shadow-[0_6px_22px_rgba(255,255,255,0.06)]"
    : "bg-gradient-to-r from-[#2563eb] via-[#2e6ef5] to-[#3b82f6] text-white font-medium shadow-[0_8px_20px_rgba(37,99,235,0.32)]";

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#0b152c]/45 backdrop-blur-sm lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      <aside
        aria-label="Navigasi utama"
        className={`fixed inset-y-3 left-3 z-40 flex flex-col rounded-[24px] transition-[width,transform] duration-200 ease-out lg:relative lg:inset-y-auto lg:left-auto lg:z-20 lg:my-3 lg:ml-3 ${surfaceCls} ${
          mobileOpen ? "w-[264px] translate-x-0" : "-translate-x-[120%] lg:translate-x-0"
        } ${rail ? "lg:w-[74px]" : "lg:w-[258px]"}`}
      >
        {/* Signature Floating Circular Edge Collapse/Expand Toggle (Desktop) */}
        <button
          type="button"
          onClick={onCollapse}
          title={rail ? "Perluas sidebar" : "Ciutkan ke ikon"}
          aria-label={rail ? "Perluas sidebar" : "Ciutkan sidebar"}
          className={`hidden lg:grid absolute -right-3.5 top-6 z-30 h-7 w-7 place-items-center rounded-full border transition hover:scale-105 active:scale-95 ${
            isDay
              ? "border-white bg-white text-[#1d4ed8] shadow-[0_6px_18px_rgba(15,45,110,0.22)] hover:bg-[#f8fbff]"
              : isNight
                ? "border-white/20 bg-[#141720] text-slate-100 shadow-[0_6px_20px_rgba(0,0,0,0.62)] hover:border-white/35 hover:bg-[#1c202c]"
                : "border-sky-200/25 bg-[#16264a] text-sky-100 shadow-[0_6px_18px_rgba(0,0,0,0.45)] hover:bg-[#1e3363]"
          }`}
        >
          {rail ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
        </button>

        {/* Top Brand Row */}
        <div
          className={`flex items-center px-3.5 pb-2.5 pt-4 ${
            rail ? "justify-center px-2" : "justify-between"
          }`}
        >
          <button
            type="button"
            onClick={() => {
              onNewPlan();
              onCloseMobile();
            }}
            title="PlanForge v2"
            className="flex items-center gap-2.5 text-left"
          >
            <span
              className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl ${
                isNight
                  ? "bg-gradient-to-br from-white via-slate-200 to-slate-400 text-[#090b10] shadow-[0_6px_18px_rgba(255,255,255,0.16)]"
                  : "bg-gradient-to-br from-[#2563eb] to-[#38bdf8] text-white shadow-[0_6px_16px_rgba(37,99,235,0.34)]"
              }`}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1">
                <path d="M4 5.5h9.5v5.5H4z" />
                <path d="M13.5 11H20v7.5H4V11" />
                <circle cx="17.5" cy="7" r="2.1" fill="currentColor" stroke="none" />
              </svg>
            </span>
            {!rail && (
              <span className="flex items-center gap-1.5">
                <span className="font-display text-[15.5px] font-bold tracking-tight">
                  PlanForge
                </span>
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[9.5px] font-semibold ${
                    isDay
                      ? "bg-[#2563eb]/12 text-[#1d4ed8]"
                      : isNight
                        ? "bg-white/12 text-slate-200"
                        : "bg-sky-400/15 text-sky-300"
                  }`}
                >
                  v2
                </span>
              </span>
            )}
          </button>

          {!rail && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onOpenGuide}
                title="Panduan Cepat"
                aria-label="Panduan Cepat"
                className={`inline-flex h-7 w-7 items-center justify-center rounded-full transition ${
                  isDay
                    ? "text-[#335185] hover:bg-white/70 hover:text-[#0f172a]"
                    : "text-[#94a3b8] hover:bg-white/10 hover:text-white"
                }`}
              >
                <HelpCircle className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Tutup menu"
                className={`inline-flex h-7 w-7 items-center justify-center rounded-full transition lg:hidden ${
                  isDay ? "text-[#335185] hover:bg-white/70" : "text-[#94a3b8] hover:bg-white/10"
                }`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {/* Profile / Account Switcher Row (Ref 2 Signature Placement) */}
        <div ref={popRef} className={`relative border-b pb-3 ${dividerCls} ${rail ? "px-2" : "px-3.5"}`}>
          <button
            type="button"
            onClick={() => setAccountOpen((prev) => !prev)}
            aria-expanded={accountOpen}
            title={user ? `${user.name} (${user.email})` : "Workspace Lokal · Masuk Akun"}
            className={`flex w-full items-center rounded-2xl transition ${
              rail ? "justify-center p-1.5" : "gap-2.5 px-2 py-1.5 text-left"
            } ${isDay ? "hover:bg-white/55" : "hover:bg-white/[0.07]"}`}
          >
            <span
              className={`relative grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-bold ${
                isNight
                  ? "bg-gradient-to-br from-slate-100 via-slate-300 to-slate-500 text-[#090b10] shadow-[0_4px_14px_rgba(0,0,0,0.45)] ring-2 ring-white/20"
                  : "bg-gradient-to-br from-[#3b82f6] via-[#60a5fa] to-[#38bdf8] text-white shadow-[0_4px_12px_rgba(37,99,235,0.28)] ring-2 ring-white/80"
              }`}
            >
              {user ? user.name.slice(0, 1).toUpperCase() : <User className="h-4 w-4" />}
              <span
                className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 bg-emerald-400 ${
                  isDay ? "border-white" : isNight ? "border-[#10121a]" : "border-[#121f3d]"
                }`}
              />
            </span>
            {!rail && (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold leading-tight">
                    {user ? user.name : "Workspace Lokal"}
                  </span>
                  <span
                    className={`mt-0.5 block truncate text-[11px] ${
                      isDay ? "text-[#475569]" : isNight ? "text-slate-400" : "text-[#8ea5cc]"
                    }`}
                  >
                    {user ? user.email : "Mode Lokal · Masuk Akun"}
                  </span>
                </span>
                <ChevronRight
                  className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                    accountOpen ? "rotate-90" : ""
                  } ${isDay ? "text-[#475569]" : isNight ? "text-slate-400" : "text-[#8ea5cc]"}`}
                />
              </>
            )}
          </button>

          {/* Account Popover Menu */}
          {accountOpen && (
            <div
              role="menu"
              className={`absolute top-[calc(100%+6px)] z-50 w-[236px] rounded-2xl border p-2 shadow-2xl ${
                rail ? "left-[calc(100%+10px)] top-0" : "left-3 right-3 w-auto"
              } ${
                isDay
                  ? "border-white/90 bg-white/95 text-[#0f172a] backdrop-blur-2xl"
                  : isNight
                    ? "border-white/15 bg-[#10121a]/96 text-white backdrop-blur-2xl"
                    : "border-sky-200/20 bg-[#101c38]/96 text-white backdrop-blur-2xl"
              }`}
            >
              <div className="flex items-center justify-between gap-2 px-2 pb-2 pt-1">
                <div className="min-w-0">
                  <strong className="block truncate text-xs font-semibold">
                    {user ? user.name : "Workspace Lokal"}
                  </strong>
                  <span className={`block truncate text-[11px] ${isDay ? "text-[#64748b]" : "text-[#8ea5cc]"}`}>
                    {user ? user.email : "Tersimpan di DB lokal (Mode Guest)"}
                  </span>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-medium ${
                    user
                      ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                      : isDay
                        ? "bg-slate-100 text-slate-600"
                        : "bg-white/10 text-slate-300"
                  }`}
                >
                  {user ? "Akun" : "Lokal"}
                </span>
              </div>

              <div className={`my-1 h-px ${isDay ? "bg-slate-200/80" : "bg-white/10"}`} />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAccountOpen(false);
                  onOpenByok();
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-[12.5px] transition ${
                  isDay ? "text-[#334155] hover:bg-slate-100" : "text-[#cbd5e1] hover:bg-white/8 hover:text-white"
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>BYOK &amp; Model</span>
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-mono text-[10px] ${
                    isDay ? "bg-slate-100 text-slate-700" : "bg-white/10 text-slate-200"
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${byokDotColor}`} />
                  <span>{byokPillLabel}</span>
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAccountOpen(false);
                  onOpenGuide();
                }}
                className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[12.5px] transition ${
                  isDay ? "text-[#334155] hover:bg-slate-100" : "text-[#cbd5e1] hover:bg-white/8 hover:text-white"
                }`}
              >
                <HelpCircle className="h-3.5 w-3.5" />
                <span>Panduan Cepat</span>
              </button>

              <div className={`my-1 h-px ${isDay ? "bg-slate-200/80" : "bg-white/10"}`} />

              {user ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setAccountOpen(false);
                    onLogout();
                  }}
                  className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[12.5px] text-rose-500 transition hover:bg-rose-500/10"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Keluar Akun</span>
                </button>
              ) : (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setAccountOpen(false);
                    onOpenAuth();
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-[12.5px] font-medium transition ${
                    isDay
                      ? "text-[#1d4ed8] hover:bg-blue-50"
                      : "text-sky-200 hover:bg-sky-500/15"
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <LogIn className="h-3.5 w-3.5" />
                    <span>Masuk / Daftar Akun</span>
                  </span>
                  <span className="rounded-full bg-[#2563eb]/15 px-1.5 py-0.5 font-mono text-[10px] text-[#2563eb] dark:text-sky-300">
                    Sync
                  </span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Search Command Palette Pill */}
        <div className={`py-3 ${rail ? "px-3" : "px-3.5"}`}>
          <button
            type="button"
            onClick={onOpenCmdk}
            title="Cari sesi atau task (Ctrl+K)"
            aria-label="Cari sesi atau task"
            className={`flex h-9 w-full items-center rounded-full border transition ${searchCls} ${
              rail ? "justify-center px-0" : "gap-2 px-3 text-left text-[12.5px]"
            }`}
          >
            <Search className="h-3.5 w-3.5 shrink-0" />
            {!rail && (
              <>
                <span className="min-w-0 truncate">Cari sesi...</span>
                <kbd
                  className={`ml-auto shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] ${
                    isDay ? "bg-slate-900/[0.06] text-[#475569]" : "bg-white/8 text-[#94a3b8]"
                  }`}
                >
                  Ctrl K
                </kbd>
              </>
            )}
          </button>
        </div>

        {/* Section: MENU (Full-Bleed Edge-to-Edge Active Bar!) */}
        <div className="pb-2">
          <div
            className={`mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] ${sectionLabelCls} ${
              rail ? "text-center px-1" : "px-4"
            }`}
          >
            MENU
          </div>

          <nav className="flex flex-col gap-0.5" aria-label="Ruang kerja">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = nav === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  title={item.label}
                  onClick={() => {
                    if (item.key === "home") onNewPlan();
                    else onNavigate(item.key);
                    onCloseMobile();
                  }}
                  className={`relative flex h-10 w-full items-center text-[13.5px] transition ${
                    rail ? "justify-center px-0" : "gap-3 px-4 text-left"
                  } ${active ? activeBarCls : itemIdleCls}`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${active ? "text-white" : iconIdleCls}`} />
                  {!rail && <span className="truncate">{item.label}</span>}
                  {!rail && item.badge && (
                    <span
                      className={`ml-auto shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                        active
                          ? "bg-white/22 text-white"
                          : item.badgeDone
                            ? isDay
                              ? "bg-emerald-500/15 text-emerald-700"
                              : "bg-emerald-500/20 text-emerald-300"
                            : isDay
                              ? "bg-[#1e3a8a]/[0.08] text-[#335185]"
                              : "bg-white/[0.08] text-[#94a3b8]"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Section: PROYEK (Saved Sessions) */}
        <div className={`min-h-0 flex-1 overflow-y-auto border-t py-2.5 ${dividerCls}`}>
          <div
            className={`mb-1.5 flex items-center text-[10px] font-semibold uppercase tracking-[0.14em] ${sectionLabelCls} ${
              rail ? "justify-center px-1" : "justify-between px-4"
            }`}
          >
            <span>{rail ? "SESI" : "PROYEK"}</span>
            {!rail && <span className="font-mono normal-case">{sessions.length}</span>}
          </div>

          {rail ? (
            <div className="flex flex-col items-center gap-1.5 px-2" role="list" aria-label="Daftar sesi proyek">
              {sessions.slice(0, 5).map((s) => {
                const isActive = s.id === activePlanId;
                const dotColor =
                  isActive && running
                    ? "bg-[#2563eb] animate-pulse"
                    : s.hasPrd && s.taskCount > 0
                      ? s.blockerCount > 0
                        ? "bg-amber-400"
                        : "bg-emerald-500"
                      : isDay
                        ? "bg-slate-400"
                        : "bg-slate-500";
                return (
                  <button
                    key={s.id}
                    type="button"
                    role="listitem"
                    onClick={() => onSelectSession(s.id)}
                    title={`${s.title} (${s.doneTaskCount || 0}/${s.taskCount})`}
                    className={`relative grid h-8 w-8 place-items-center rounded-xl text-[11px] font-bold transition ${
                      isActive
                        ? isNight
                          ? "bg-white/16 text-white ring-1 ring-white/30"
                          : "bg-[#2563eb]/18 text-[#1d4ed8] ring-1 ring-[#2563eb]/35 dark:text-sky-200"
                        : isDay
                          ? "bg-white/50 text-[#334155] hover:bg-white/85"
                          : "bg-white/[0.06] text-slate-300 hover:bg-white/12"
                    }`}
                  >
                    <span>{(s.title || "P").slice(0, 1).toUpperCase()}</span>
                    <span className={`absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full ${dotColor}`} />
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col gap-0.5 px-2.5" role="list" aria-label="Daftar sesi proyek">
              {sessions.length === 0 ? (
                <p className={`px-2 py-2 text-[11.5px] leading-relaxed ${isDay ? "text-[#475569]/80" : "text-[#7d93b8]"}`}>
                  Belum ada sesi tersimpan. Tulis ide untuk memulai proyek pertama.
                </p>
              ) : (
                sessions.map((s) => {
                  const isActive = s.id === activePlanId;
                  const dotColor =
                    isActive && running
                      ? "bg-[#2563eb] animate-pulse"
                      : s.hasPrd && s.taskCount > 0
                        ? s.blockerCount > 0
                          ? "bg-amber-400"
                          : "bg-emerald-500"
                        : isDay
                          ? "bg-slate-400/70"
                          : "bg-white/25";
                  const doneCount = s.doneTaskCount || 0;
                  const allDone = s.taskCount > 0 && doneCount >= s.taskCount;
                  const meta =
                    s.taskCount > 0
                      ? doneCount > 0
                        ? `${doneCount}/${s.taskCount}`
                        : `${s.taskCount}t`
                      : s.hasPrd
                        ? "plan"
                        : "draft";
                  return (
                    <div
                      key={s.id}
                      role="listitem"
                      className={`group flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[12.5px] transition ${
                        isActive
                          ? isDay
                            ? "bg-white/80 font-semibold text-[#0f172a] shadow-sm"
                            : "bg-white/10 font-medium text-white"
                          : isDay
                            ? "text-[#334155] hover:bg-white/50 hover:text-[#0f172a]"
                            : "text-[#a5b4cf] hover:bg-white/[0.06] hover:text-white"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSession(s.id);
                          onCloseMobile();
                        }}
                        title={s.title}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <span className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`} />
                        <span className="min-w-0 flex-1 truncate">{s.title}</span>
                        <span
                          className={`shrink-0 font-mono text-[10.5px] ${
                            allDone
                              ? isDay
                                ? "text-emerald-700 font-semibold"
                                : "text-emerald-300"
                              : isDay
                                ? "text-[#64748b]"
                                : "text-[#7d93b8]"
                          }`}
                        >
                          {meta}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteSession(s.id);
                        }}
                        title={`Hapus sesi ${s.title}`}
                        aria-label={`Hapus sesi ${s.title}`}
                        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-slate-400 opacity-0 transition hover:bg-rose-500/15 hover:text-rose-500 group-hover:opacity-100 focus:opacity-100"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Section: UMUM (Pinned Bottom — Ref 2 GENERAL section) */}
        <div className={`border-t pb-3 pt-2.5 ${dividerCls}`}>
          <div
            className={`mb-1 text-[10px] font-semibold uppercase tracking-[0.14em] ${sectionLabelCls} ${
              rail ? "text-center px-1" : "px-4"
            }`}
          >
            UMUM
          </div>

          <div className="flex flex-col gap-0.5">
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                title={
                  isNight
                    ? "Tema Malam aktif — klik untuk Mode Siang"
                    : "Tema Siang aktif — klik untuk Mode Malam"
                }
                aria-label={isNight ? "Beralih ke Mode Siang" : "Beralih ke Mode Malam"}
                className={`flex h-9 w-full items-center text-[13px] transition ${itemIdleCls} ${
                  rail ? "justify-center px-0" : "gap-3 px-4 text-left"
                }`}
              >
                {isNight ? (
                  <Moon className="h-4 w-4 shrink-0 text-slate-200" />
                ) : (
                  <Sun className={`h-4 w-4 shrink-0 ${iconIdleCls}`} />
                )}
                {!rail && (
                  <>
                    <span className="truncate">Tema</span>
                    <span
                      className={`ml-auto shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] ${
                        isDay
                          ? "bg-[#1e3a8a]/[0.08] text-[#335185]"
                          : isNight
                            ? "bg-white/[0.12] text-slate-200"
                            : "bg-white/[0.08] text-[#94a3b8]"
                      }`}
                    >
                      {isNight ? "Malam" : "Siang"}
                    </span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onOpenByok();
                onCloseMobile();
              }}
              title={`BYOK & Model (${prof.label})`}
              className={`flex h-9 w-full items-center text-[13px] transition ${itemIdleCls} ${
                rail ? "justify-center px-0" : "gap-3 px-4 text-left"
              }`}
            >
              <span className="relative inline-flex shrink-0">
                <KeyRound className={`h-4 w-4 ${iconIdleCls}`} />
                <span className={`absolute -right-1 -top-0.5 h-2 w-2 rounded-full ${byokDotColor}`} />
              </span>
              {!rail && (
                <>
                  <span className="truncate">BYOK &amp; Model</span>
                  <span
                    className={`ml-auto shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] ${
                      isDay
                        ? "bg-[#1e3a8a]/[0.08] text-[#335185]"
                        : isNight
                          ? "bg-white/[0.10] text-slate-300"
                          : "bg-white/[0.08] text-[#94a3b8]"
                    }`}
                  >
                    {byokPillLabel}
                  </span>
                </>
              )}
            </button>

            {user ? (
              <button
                type="button"
                onClick={() => {
                  onLogout();
                  onCloseMobile();
                }}
                title="Keluar Akun"
                className={`flex h-9 w-full items-center text-[13px] transition ${
                  isDay ? "text-rose-600 hover:bg-rose-500/10" : "text-rose-300 hover:bg-rose-500/15"
                } ${rail ? "justify-center px-0" : "gap-3 px-4 text-left"}`}
              >
                <LogOut className="h-4 w-4 shrink-0" />
                {!rail && <span className="truncate">Keluar</span>}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onOpenAuth();
                  onCloseMobile();
                }}
                title="Masuk / Daftar Akun"
                className={`flex h-9 w-full items-center text-[13px] transition ${itemIdleCls} ${
                  rail ? "justify-center px-0" : "gap-3 px-4 text-left"
                }`}
              >
                <LogIn className={`h-4 w-4 shrink-0 ${iconIdleCls}`} />
                {!rail && <span className="truncate">Masuk Akun</span>}
              </button>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
