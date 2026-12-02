"use client";

import { memo, useEffect, useRef, useState } from "react";
import {
  Activity,
  Blocks,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  FileText,
  Folder,
  FolderOpen,
  KeyRound,
  LogIn,
  LogOut,
  MessageSquare,
  Plug,
  Plus,
  Search,
  ShieldCheck,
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
  useDaySurface?: boolean;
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
  onOpenFolderSession?: () => void;
  onNavigate: (dest: NavSection) => void;
  onSelectSession: (id: string) => void;
  onDeleteSession: (id: string) => void;
  onOpenByok: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
  onOpenGuide: () => void;
}

function formatRelativeTime(iso: string): string {
  if (!iso) return "";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "baru";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}j`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}h`;
  const months = Math.floor(days / 30);
  return `${months}bln`;
}

const WORKSPACE_ITEMS: Array<{
  key: NavSection;
  label: string;
  icon: typeof FileText;
}> = [
  { key: "studio", label: "Plan Studio", icon: FileText },
  { key: "connect", label: "Connect", icon: Plug },
  { key: "monitor", label: "Monitor", icon: Activity },
  { key: "gates", label: "Gates & Prompts", icon: ShieldCheck },
  { key: "templates", label: "Templates", icon: Blocks }
];

export const Sidebar = memo(function Sidebar({
  collapsed,
  mobileOpen,
  nav,
  theme = "day",
  useDaySurface,
  user,
  sessions,
  activePlanId,
  byok,
  running,
  onCollapse,
  onCloseMobile,
  onOpenCmdk,
  onNewPlan,
  onOpenFolderSession,
  onNavigate,
  onSelectSession,
  onDeleteSession,
  onOpenByok,
  onOpenAuth,
  onLogout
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

  const isNight = theme === "night";
  const isHome = nav === "home";
  const isDay = !isNight && (useDaySurface ?? isHome);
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

  // Docked full-height surface tokens (0 blur in Studio, lightweight blur(8px) only on static Home sky)
  const surfaceCls = isDay
    ? isHome
      ? "pf-sidebar-day-home text-[#0f172a]"
      : "pf-sidebar-day-studio text-[#0f172a]"
    : isHome
      ? "pf-sidebar-night-home text-[#f8fafc]"
      : "pf-sidebar-night text-[#f8fafc]";

  const dividerCls = isDay ? "border-[#0f172a]/[0.075]" : "border-white/[0.075]";
  const sectionLabelCls = isDay ? "text-[#64748b]" : "text-slate-500";
  const itemIdleCls = isDay
    ? "text-[#334155] hover:bg-slate-900/[0.045] hover:text-[#0f172a]"
    : "text-slate-300 hover:bg-white/[0.05] hover:text-white";
  const iconIdleCls = isDay ? "text-[#475569]" : "text-slate-400";
  const itemActiveCls = isDay
    ? "bg-[#2563eb]/[0.10] font-semibold text-[#1d4ed8] shadow-[inset_2.5px_0_0_#2563eb]"
    : "bg-white/[0.09] font-medium text-white shadow-[inset_2.5px_0_0_#ffffff]";
  const searchCls = isDay
    ? "border-[#0f172a]/[0.09] bg-slate-900/[0.03] text-[#475569] hover:border-[#0f172a]/[0.16] hover:bg-white hover:text-[#0f172a]"
    : "border-white/[0.09] bg-white/[0.04] text-slate-400 hover:border-white/[0.18] hover:bg-white/[0.07] hover:text-white";

  const newPlanBtnCls = isHome
    ? isDay
      ? "border-[#2563eb]/35 bg-[#2563eb] text-white shadow-[0_6px_16px_rgba(37,99,235,0.24)] hover:bg-[#1d4ed8]"
      : "border-white/25 bg-white text-[#090b10] shadow-[0_6px_18px_rgba(255,255,255,0.14)] hover:bg-slate-100"
    : isDay
      ? "border-[#0f172a]/[0.10] bg-white text-[#0f172a] hover:border-[#0f172a]/[0.18] hover:bg-slate-50"
      : "border-white/[0.11] bg-white/[0.05] text-slate-100 hover:border-white/[0.22] hover:bg-white/[0.09]";

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#070b14]/55 lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      <aside
        aria-label="Navigasi utama"
        className={`fixed inset-y-0 left-0 z-40 flex h-full shrink-0 flex-col transition-[width,transform] duration-200 ease-out lg:relative lg:z-20 ${surfaceCls} ${
          mobileOpen ? "w-[258px] translate-x-0" : "-translate-x-full lg:translate-x-0"
        } ${rail ? "lg:w-[64px]" : "lg:w-[252px]"}`}
      >
        {/* Top Brand Row + Docked Collapse Toggle (No ? icon!) */}
        <div
          className={`flex h-14 shrink-0 items-center ${
            rail ? "justify-center px-2" : "justify-between px-3.5"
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
              className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ${
                isNight
                  ? "bg-gradient-to-br from-white via-slate-200 to-slate-400 text-[#090b10]"
                  : "bg-gradient-to-br from-[#2563eb] to-[#38bdf8] text-white"
              }`}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M4 5.5h9.5v5.5H4z" />
                <path d="M13.5 11H20v7.5H4V11" />
                <circle cx="17.5" cy="7" r="2.1" fill="currentColor" stroke="none" />
              </svg>
            </span>
            {!rail && (
              <span className="flex items-center gap-1.5">
                <span className="font-display text-[15px] font-bold tracking-tight">
                  PlanForge
                </span>
                <span
                  className={`rounded-md px-1.5 py-0.5 font-mono text-[9.5px] font-semibold ${
                    isDay
                      ? "bg-slate-900/[0.06] text-[#475569]"
                      : "bg-white/[0.09] text-slate-300"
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
                onClick={onCollapse}
                title="Ciutkan sidebar"
                aria-label="Ciutkan sidebar"
                className={`hidden h-7 w-7 items-center justify-center rounded-lg transition lg:inline-flex ${itemIdleCls}`}
              >
                <ChevronsLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Tutup menu"
                className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition lg:hidden ${itemIdleCls}`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {/* Expand Toggle when Collapsed (Rail Mode) */}
        {rail && (
          <div className="flex justify-center pb-2">
            <button
              type="button"
              onClick={onCollapse}
              title="Perluas sidebar"
              aria-label="Perluas sidebar"
              className={`hidden h-7 w-9 items-center justify-center rounded-lg transition lg:inline-flex ${itemIdleCls}`}
            >
              <ChevronsRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Search Pill + Full-Width New Plan Button */}
        <div className={`shrink-0 space-y-2 pb-3 ${rail ? "px-2.5" : "px-3"}`}>
          <button
            type="button"
            onClick={onOpenCmdk}
            title="Cari sesi atau task (Ctrl+K)"
            aria-label="Cari sesi atau task"
            className={`flex h-8.5 w-full items-center rounded-lg border transition ${searchCls} ${
              rail ? "justify-center px-0" : "gap-2 px-2.5 text-left text-[12px]"
            }`}
          >
            <Search className="h-3.5 w-3.5 shrink-0" />
            {!rail && (
              <>
                <span className="min-w-0 truncate">Cari sesi...</span>
                <kbd
                  className={`ml-auto shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] ${
                    isDay ? "bg-slate-900/[0.06] text-[#64748b]" : "bg-white/[0.07] text-slate-400"
                  }`}
                >
                  Ctrl K
                </kbd>
              </>
            )}
          </button>

          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => {
                onNewPlan();
                onCloseMobile();
              }}
              title="New Plan"
              className={`flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border text-[12.5px] font-medium transition ${newPlanBtnCls}`}
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              {!rail && <span>New Plan</span>}
            </button>

            {!rail && onOpenFolderSession && (
              <button
                type="button"
                onClick={() => {
                  onOpenFolderSession();
                  onCloseMobile();
                }}
                title="Buka atau pulihkan proyek dari folder lokal (.planforge/plan.json)"
                aria-label="Buka proyek dari folder lokal"
                className={`inline-flex h-9 shrink-0 items-center justify-center gap-1 rounded-lg border px-2.5 text-[11.5px] font-medium transition ${searchCls}`}
              >
                <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                <span>Folder</span>
              </button>
            )}
          </div>
        </div>

        {/* Section: WORKSPACE (Clean, Compact, ZERO Right-Side Badges!) */}
        <div className={`shrink-0 border-t py-2.5 ${dividerCls} ${rail ? "px-2" : "px-3"}`}>
          {!rail && (
            <div
              className={`mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-[0.14em] ${sectionLabelCls}`}
            >
              WORKSPACE
            </div>
          )}

          <nav className="flex flex-col gap-0.5" aria-label="Ruang kerja">
            {WORKSPACE_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = nav === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  title={item.label}
                  onClick={() => {
                    onNavigate(item.key);
                    onCloseMobile();
                  }}
                  className={`flex h-8.5 w-full items-center rounded-lg text-[13px] transition ${
                    rail ? "justify-center px-0" : "gap-2.5 px-2.5 text-left"
                  } ${active ? itemActiveCls : itemIdleCls}`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active
                        ? isDay
                          ? "text-[#2563eb]"
                          : "text-white"
                        : iconIdleCls
                    }`}
                  />
                  {!rail && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Section: RECENT SESSIONS (Dedicated Spacious Scroll Area!) */}
        <div className={`min-h-0 flex-1 overflow-y-auto border-t py-2.5 ${dividerCls}`}>
          <div
            className={`mb-1.5 flex items-center text-[10px] font-semibold uppercase tracking-[0.14em] ${sectionLabelCls} ${
              rail ? "justify-center px-1" : "justify-between px-4"
            }`}
          >
            <span>{rail ? "SESI" : "RECENT SESSIONS"}</span>
            {!rail && sessions.length > 0 && (
              <span className="font-mono text-[10px] tabular-nums">{sessions.length}</span>
            )}
          </div>

          {rail ? (
            <div
              className="flex flex-col items-center gap-1.5 px-2"
              role="list"
              aria-label="Daftar sesi proyek"
            >
              {sessions.slice(0, 8).map((s) => {
                const isActive = s.id === activePlanId;
                const dotColor =
                  isActive && running
                    ? "bg-[#2563eb] animate-pulse"
                    : s.hasPrd && s.taskCount > 0
                      ? s.blockerCount > 0
                        ? "bg-amber-400"
                        : "bg-emerald-500"
                      : isDay
                        ? "bg-slate-300"
                        : "bg-slate-600";
                return (
                  <button
                    key={s.id}
                    type="button"
                    role="listitem"
                    onClick={() => onSelectSession(s.id)}
                    title={s.title}
                    className={`relative grid h-8 w-8 place-items-center rounded-lg text-[11px] font-bold transition ${
                      isActive
                        ? isDay
                          ? "bg-[#2563eb]/12 text-[#1d4ed8] ring-1 ring-[#2563eb]/30"
                          : "bg-white/14 text-white ring-1 ring-white/25"
                        : isDay
                          ? "bg-slate-100 text-[#334155] hover:bg-slate-200/80"
                          : "bg-white/[0.05] text-slate-300 hover:bg-white/[0.11]"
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
                <div className="px-2 py-2.5">
                  <p
                    className={`text-[11.5px] leading-relaxed ${
                      isDay ? "text-[#64748b]" : "text-slate-500"
                    }`}
                  >
                    Belum ada riwayat proyek di browser ini.
                  </p>
                  {onOpenFolderSession && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenFolderSession();
                        onCloseMobile();
                      }}
                      className={`mt-2 inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${searchCls}`}
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      <span>Muat dari Folder Proyek</span>
                    </button>
                  )}
                </div>
              ) : (
                sessions.map((s) => {
                  const isActive = s.id === activePlanId;
                  const relTime = formatRelativeTime(s.updatedAt);
                  const RowIcon = isActive ? MessageSquare : Folder;
                  return (
                    <div
                      key={s.id}
                      role="listitem"
                      className={`group flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[12.5px] transition ${
                        isActive
                          ? itemActiveCls
                          : isDay
                            ? "text-[#334155] hover:bg-slate-900/[0.045] hover:text-[#0f172a]"
                            : "text-slate-300 hover:bg-white/[0.05] hover:text-white"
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
                        <RowIcon
                          className={`h-3.5 w-3.5 shrink-0 ${
                            isActive
                              ? isDay
                                ? "text-[#2563eb]"
                                : "text-white"
                              : iconIdleCls
                          }`}
                        />
                        <span className="min-w-0 flex-1 truncate">{s.title}</span>
                        {relTime && (
                          <span
                            className={`shrink-0 font-mono text-[10.5px] tabular-nums group-hover:hidden ${
                              isDay ? "text-[#94a3b8]" : "text-slate-500"
                            }`}
                          >
                            {relTime}
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteSession(s.id);
                        }}
                        title={`Hapus sesi ${s.title}`}
                        aria-label={`Hapus sesi ${s.title}`}
                        className="hidden h-5 w-5 shrink-0 items-center justify-center rounded-md text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-500 group-hover:inline-flex focus:inline-flex"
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

        {/* Single Slim Bottom Workspace / Account Footer (No UMUM, No Tema, No BYOK row!) */}
        <div ref={popRef} className={`relative shrink-0 border-t p-2.5 ${dividerCls}`}>
          <button
            type="button"
            onClick={() => setAccountOpen((prev) => !prev)}
            aria-expanded={accountOpen}
            title={user ? `${user.name} (${user.email})` : "Workspace Lokal · Masuk Akun"}
            className={`flex w-full items-center rounded-xl transition ${
              rail ? "justify-center p-1.5" : "gap-2.5 px-2 py-1.5 text-left"
            } ${itemIdleCls}`}
          >
            <span
              className={`relative grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-bold ${
                isNight
                  ? "bg-white/[0.12] text-slate-100 ring-1 ring-white/15"
                  : isDay
                    ? "bg-slate-900/[0.08] text-[#0f172a]"
                    : "bg-white/[0.12] text-white"
              }`}
            >
              {user ? user.name.slice(0, 1).toUpperCase() : <User className="h-4 w-4" />}
              <span
                className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 bg-emerald-400 ${
                  isDay ? "border-white" : "border-[#0a0c11]"
                }`}
              />
            </span>
            {!rail && (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-semibold leading-tight">
                    {user ? user.name : "Workspace Lokal"}
                  </span>
                  <span
                    className={`mt-0.5 block truncate text-[11px] ${
                      isDay ? "text-[#64748b]" : "text-slate-500"
                    }`}
                  >
                    {user ? user.email : "Local workspace"}
                  </span>
                </span>
                <ChevronRight
                  className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                    accountOpen ? "-rotate-90" : ""
                  } ${isDay ? "text-[#64748b]" : "text-slate-500"}`}
                />
              </>
            )}
          </button>

          {/* Upward Account Popover Menu */}
          {accountOpen && (
            <div
              role="menu"
              className={`absolute bottom-[calc(100%+8px)] z-50 w-[236px] rounded-2xl border p-2 shadow-2xl ${
                rail ? "left-[calc(100%+10px)] bottom-2" : "left-2.5 right-2.5 w-auto"
              } ${
                isDay
                  ? "border-slate-200 bg-white text-[#0f172a]"
                  : "border-white/14 bg-[#10121a] text-white"
              }`}
            >
              <div className="flex items-center justify-between gap-2 px-2 pb-2 pt-1">
                <div className="min-w-0">
                  <strong className="block truncate text-xs font-semibold">
                    {user ? user.name : "Workspace Lokal"}
                  </strong>
                  <span className={`block truncate text-[11px] ${isDay ? "text-[#64748b]" : "text-slate-400"}`}>
                    {user ? user.email : "Tersimpan di DB lokal (Mode Guest)"}
                  </span>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-medium ${
                    user
                      ? "bg-emerald-500/15 text-emerald-500"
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
                  isDay ? "text-[#334155] hover:bg-slate-100" : "text-slate-300 hover:bg-white/[0.07] hover:text-white"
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
                      : "text-white hover:bg-white/[0.08]"
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <LogIn className="h-3.5 w-3.5" />
                    <span>Masuk / Daftar Akun</span>
                  </span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                      isDay ? "bg-blue-50 text-[#2563eb]" : "bg-white/12 text-slate-200"
                    }`}
                  >
                    Sync
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
      </aside>
    </>
  );
});
