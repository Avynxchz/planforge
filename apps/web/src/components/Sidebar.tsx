"use client";

import { useEffect, useRef, useState } from "react";
import {
  Activity,
  Blocks,
  ChevronsUpDown,
  FileText,
  HelpCircle,
  KeyRound,
  LogIn,
  LogOut,
  PanelLeftClose,
  Plug,
  Plus,
  Search,
  ShieldCheck,
  User,
  X
} from "lucide-react";
import { PROVIDERS } from "@/lib/ai/providers";
import type { AuthUser, ByokConfig, NavSection, SessionSummary } from "./types";

interface SidebarProps {
  collapsed: boolean;
  mobileOpen: boolean;
  nav: NavSection;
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

  const prof = PROVIDERS[byok.provider];
  const hasKeyOrFree =
    byok.provider === "demo" ||
    !prof.needsKey ||
    Boolean(byok.apiKey.trim()) ||
    Boolean(byok.savedKeyHints[byok.provider]);
  const byokDotColor =
    byok.provider === "demo" || (hasKeyOrFree && byok.verified)
      ? "bg-emerald-400"
      : hasKeyOrFree
        ? "bg-amber-400"
        : "bg-amber-400/70";
  const byokPillLabel =
    byok.provider === "demo"
      ? "Demo"
      : hasKeyOrFree
        ? prof.label.split(" ")[0]
        : "Atur";

  const studioBadge =
    activeTaskCount > 0 && activeDoneTaskCount > 0
      ? `${activeDoneTaskCount}/${activeTaskCount}`
      : `${activeTaskCount} task`;
  const studioAllDone = activeTaskCount > 0 && activeDoneTaskCount >= activeTaskCount;

  const navItems: Array<{
    key: NavSection;
    label: string;
    icon: typeof FileText;
    badge?: string;
    badgeDone?: boolean;
  }> = [
    { key: "studio", label: "Plan Studio", icon: FileText, badge: studioBadge, badgeDone: studioAllDone },
    { key: "connect", label: "Connect", icon: Plug, badge: "MCP" },
    { key: "monitor", label: "Monitor", icon: Activity, badge: "Live" },
    { key: "gates", label: "Gates & Prompts", icon: ShieldCheck },
    { key: "templates", label: "Templates", icon: Blocks, badge: "5" }
  ];

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      <aside
        aria-label="Navigasi utama"
        className={`fixed inset-y-0 left-0 z-40 flex w-[272px] flex-col border-r border-white/10 bg-[#0d0e15]/90 backdrop-blur-md transition-transform duration-200 lg:static lg:z-20 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        } ${collapsed ? "lg:hidden" : "lg:flex"}`}
      >
        {/* Top brand bar */}
        <div className="flex items-center justify-between px-3.5 pb-2.5 pt-3.5">
          <div className="flex items-center gap-2.5 text-[14.5px] font-semibold tracking-tight text-white">
            <span className="grid h-7 w-7 place-items-center rounded-lg border border-white/12 bg-white/5 text-[var(--accent)]">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M4 5h10v6H4z" />
                <path d="M14 11h6v8H4v-8" />
                <circle cx="17" cy="7" r="2" fill="currentColor" stroke="none" />
              </svg>
            </span>
            <span>PlanForge</span>
            <span className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-[#a5a8b8]">
              v2
            </span>
          </div>
          <button
            type="button"
            onClick={mobileOpen ? onCloseMobile : onCollapse}
            title="Sembunyikan sidebar"
            aria-label="Sembunyikan sidebar"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#a5a8b8] transition hover:bg-white/8 hover:text-white"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        </div>

        {/* Search Command Palette Trigger */}
        <div className="px-3 pb-2.5">
          <button
            type="button"
            onClick={onOpenCmdk}
            className="flex h-9 w-full items-center gap-2 rounded-xl border border-white/10 bg-white/[0.045] px-2.5 text-left text-[13px] text-[#6e7285] transition hover:border-white/20 hover:bg-white/8 hover:text-[#a5a8b8]"
          >
            <Search className="h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 truncate">Cari sesi atau task</span>
            <kbd className="ml-auto shrink-0 whitespace-nowrap rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[10.5px] text-[#6e7285]">
              Ctrl K
            </kbd>
          </button>
        </div>

        {/* Primary Workspace Navigation */}
        <nav className="flex flex-col gap-0.5 px-2.5 pb-2.5" aria-label="Ruang kerja">
          <button
            type="button"
            onClick={() => {
              onNewPlan();
              onCloseMobile();
            }}
            className={`flex h-9 w-full items-center gap-2.5 rounded-xl border px-2.5 text-left text-[13.5px] transition ${
              nav === "home"
                ? "border-white/10 bg-white/10 font-medium text-white"
                : "border-transparent text-[#cdd0dc] hover:bg-white/5 hover:text-white"
            }`}
          >
            <Plus className="h-4 w-4 shrink-0 text-[var(--accent)]" />
            <span>New Plan</span>
          </button>

          {navItems.map((item) => {
            const Icon = item.icon;
            const active = nav === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  onNavigate(item.key);
                  onCloseMobile();
                }}
                className={`flex h-9 w-full items-center gap-2.5 rounded-xl border px-2.5 text-left text-[13.5px] transition ${
                  active
                    ? "border-white/10 bg-white/10 font-medium text-white"
                    : "border-transparent text-[#cdd0dc] hover:bg-white/5 hover:text-white"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${active ? "text-[var(--accent)]" : "text-[#6e7285]"}`}
                />
                <span className="truncate">{item.label}</span>
                {item.badge && (
                  <span
                    className={`ml-auto shrink-0 rounded-full px-2 py-0.5 font-mono text-[10.5px] ${
                      item.badgeDone
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-white/[0.06] text-[#8f93a8]"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Isolated Project Sessions List (DB-backed) */}
        <div className="min-h-0 flex-1 overflow-y-auto border-t border-white/[0.07] px-2.5 py-2.5">
          <div className="mb-2 flex items-center justify-between px-1.5 text-[11px] font-medium uppercase tracking-wider text-[#6e7285]">
            <span>Sesi Proyek</span>
            <span className="font-mono normal-case">{sessions.length}</span>
          </div>

          <div className="flex flex-col gap-1" role="list" aria-label="Daftar sesi proyek">
            {sessions.length === 0 ? (
              <p className="px-2 py-2 text-xs text-[#6e7285]">
                Belum ada sesi tersimpan. Tulis ide untuk memulai proyek pertama.
              </p>
            ) : (
              sessions.map((s) => {
                const isActive = s.id === activePlanId;
                const dotColor =
                  isActive && running
                    ? "bg-[var(--accent)] animate-pulse"
                    : s.hasPrd && s.taskCount > 0
                      ? s.blockerCount > 0
                        ? "bg-amber-400"
                        : "bg-emerald-400"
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
                    className={`group flex items-center gap-1.5 rounded-xl border px-2 py-1.5 text-[12.5px] transition ${
                      isActive
                        ? "border-white/10 bg-white/[0.085] font-medium text-white"
                        : "border-transparent text-[#a5a8b8] hover:bg-white/5 hover:text-white"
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
                          allDone ? "text-emerald-300" : "text-[#6e7285]"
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
                      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[#6e7285] opacity-0 transition hover:bg-red-500/15 hover:text-red-300 group-hover:opacity-100 focus:opacity-100"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Bottom Pinned Account Card + Upward Popover */}
        <div ref={popRef} className="relative border-t border-white/[0.07] p-2.5">
          {accountOpen && (
            <div
              role="menu"
              className="glass-strong absolute inset-x-2.5 bottom-[calc(100%+6px)] z-50 rounded-2xl p-2"
            >
              <div className="flex items-center justify-between gap-2 px-2 pb-2 pt-1">
                <div className="min-w-0">
                  <strong className="block truncate text-xs font-semibold text-white">
                    {user ? user.name : "Workspace Lokal"}
                  </strong>
                  <span className="block truncate text-[11px] text-[#6e7285]">
                    {user ? user.email : "Tersimpan di DB lokal (Mode Guest)"}
                  </span>
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                    user
                      ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
                      : "border-white/15 bg-white/5 text-[#a5a8b8]"
                  }`}
                >
                  {user ? "Akun" : "Lokal"}
                </span>
              </div>

              <div className="my-1 h-px bg-white/10" />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAccountOpen(false);
                  onOpenByok();
                }}
                className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-[12.5px] text-[#a5a8b8] transition hover:bg-white/8 hover:text-white"
              >
                <span className="inline-flex items-center gap-2">
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>BYOK &amp; Model</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[10.5px]">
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
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[12.5px] text-[#a5a8b8] transition hover:bg-white/8 hover:text-white"
              >
                <HelpCircle className="h-3.5 w-3.5" />
                <span>Panduan Cepat</span>
              </button>

              <div className="my-1 h-px bg-white/10" />

              {user ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setAccountOpen(false);
                    onLogout();
                  }}
                  className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[12.5px] text-red-300 transition hover:bg-red-500/15"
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
                  className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-[12.5px] text-white transition hover:bg-white/8"
                >
                  <span className="inline-flex items-center gap-2">
                    <LogIn className="h-3.5 w-3.5 text-[var(--accent)]" />
                    <span>Masuk / Daftar Akun</span>
                  </span>
                  <span className="rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--accent)]">
                    Sync
                  </span>
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setAccountOpen((prev) => !prev)}
            aria-expanded={accountOpen}
            className="flex w-full items-center gap-2.5 rounded-xl border border-transparent p-2 text-left transition hover:border-white/10 hover:bg-white/6"
          >
            <span className="relative grid h-8 w-8 shrink-0 place-items-center rounded-full border border-white/15 bg-white/8 text-xs font-semibold text-white">
              {user ? user.name.slice(0, 1).toUpperCase() : <User className="h-4 w-4" />}
              <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#0d0e15] bg-emerald-400" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium text-white">
                {user ? user.name : "Workspace Lokal"}
              </span>
              <span className="block truncate text-[11px] text-[#6e7285]">
                {user ? user.email : "Mode Lokal · Masuk Akun"}
              </span>
            </span>
            <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-[#6e7285]" />
          </button>
        </div>
      </aside>
    </>
  );
}
