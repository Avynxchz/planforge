"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  Check,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Home,
  Loader2,
  Monitor,
  Pencil,
  Search,
  X
} from "lucide-react";
import type {
  BreadcrumbItem,
  FolderEntryItem,
  QuickPlaceItem
} from "@/lib/local-dir-browser";
import type { StudioSurfaceTone } from "../workspace/WorkspaceHeader";

interface FolderPickerModalProps {
  open: boolean;
  initialDir: string;
  surfaceTone?: StudioSurfaceTone;
  openingOsExplorer?: boolean;
  onSelect: (folderPath: string) => void;
  onOpenOsExplorer?: () => void;
  onClose: () => void;
}

interface BrowseResponse {
  ok: boolean;
  error?: string;
  currentDir?: string;
  parentDir?: string | null;
  canSelectCurrent?: boolean;
  breadcrumbs?: BreadcrumbItem[];
  folders?: FolderEntryItem[];
  drives?: QuickPlaceItem[];
  quickPlaces?: QuickPlaceItem[];
  createdPath?: string;
}

function QuickPlaceIcon({ kind }: { kind: QuickPlaceItem["kind"] }) {
  switch (kind) {
    case "home":
      return <Home className="h-3.5 w-3.5 shrink-0" />;
    case "desktop":
      return <Monitor className="h-3.5 w-3.5 shrink-0" />;
    case "documents":
      return <FileText className="h-3.5 w-3.5 shrink-0" />;
    case "downloads":
      return <Download className="h-3.5 w-3.5 shrink-0" />;
    default:
      return <HardDrive className="h-3.5 w-3.5 shrink-0" />;
  }
}

export function FolderPickerModal({
  open,
  initialDir,
  surfaceTone = "night",
  openingOsExplorer = false,
  onSelect,
  onOpenOsExplorer,
  onClose
}: FolderPickerModalProps) {
  const isDay = surfaceTone === "day";

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [currentDir, setCurrentDir] = useState("");
  const [parentDir, setParentDir] = useState<string | null>(null);
  const [canSelectCurrent, setCanSelectCurrent] = useState(false);
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>([]);
  const [folders, setFolders] = useState<FolderEntryItem[]>([]);
  const [drives, setDrives] = useState<QuickPlaceItem[]>([]);
  const [quickPlaces, setQuickPlaces] = useState<QuickPlaceItem[]>([]);

  const [selectedFolder, setSelectedFolder] = useState<FolderEntryItem | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [editingPath, setEditingPath] = useState(false);
  const [pathDraft, setPathDraft] = useState("");
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [mkdirBusy, setMkdirBusy] = useState(false);

  const newFolderInputRef = useRef<HTMLInputElement | null>(null);
  const pathInputRef = useRef<HTMLInputElement | null>(null);

  const loadDirectory = useCallback(async (dirToLoad: string) => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/connect/browse-dir", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "list", dir: dirToLoad })
      });
      const data = (await res.json()) as BrowseResponse;
      if (!res.ok || !data.ok) {
        setError(data.error || "Gagal membaca direktori lokal.");
        return;
      }
      setCurrentDir(data.currentDir || "");
      setParentDir(data.parentDir ?? null);
      setCanSelectCurrent(Boolean(data.canSelectCurrent));
      setBreadcrumbs(data.breadcrumbs || []);
      setFolders(data.folders || []);
      setDrives(data.drives || []);
      setQuickPlaces(data.quickPlaces || []);
      setSelectedFolder(null);
      setSearchQuery("");
      setPathDraft(data.currentDir || "");
      setEditingPath(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat folder lokal.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setCreatingFolder(false);
    setNewFolderName("");
    void loadDirectory(initialDir);
  }, [open, initialDir, loadDirectory]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (creatingFolder) {
          setCreatingFolder(false);
          setNewFolderName("");
        } else if (editingPath) {
          setEditingPath(false);
          setPathDraft(currentDir);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, creatingFolder, editingPath, currentDir, onClose]);

  useEffect(() => {
    if (creatingFolder) {
      setTimeout(() => newFolderInputRef.current?.focus(), 20);
    }
  }, [creatingFolder]);

  useEffect(() => {
    if (editingPath) {
      setTimeout(() => {
        pathInputRef.current?.focus();
        pathInputRef.current?.select();
      }, 20);
    }
  }, [editingPath]);

  const filteredFolders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return folders;
    return folders.filter((f) => f.name.toLowerCase().includes(q));
  }, [folders, searchQuery]);

  const effectivePath = selectedFolder ? selectedFolder.path : currentDir;
  const canConfirm = Boolean(selectedFolder || (currentDir && canSelectCurrent));

  async function handleCreateFolder() {
    const name = newFolderName.trim();
    if (!name || !currentDir) return;
    setMkdirBusy(true);
    setError("");
    try {
      const res = await fetch("/api/connect/browse-dir", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mkdir", dir: currentDir, name })
      });
      const data = (await res.json()) as BrowseResponse;
      if (!res.ok || !data.ok) {
        setError(data.error || "Gagal membuat folder baru.");
        return;
      }
      setCurrentDir(data.currentDir || "");
      setParentDir(data.parentDir ?? null);
      setCanSelectCurrent(Boolean(data.canSelectCurrent));
      setBreadcrumbs(data.breadcrumbs || []);
      setFolders(data.folders || []);
      setDrives(data.drives || []);
      setQuickPlaces(data.quickPlaces || []);
      setSelectedFolder(null);
      setSearchQuery("");
      setPathDraft(data.currentDir || "");
      setCreatingFolder(false);
      setNewFolderName("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membuat folder baru.");
    } finally {
      setMkdirBusy(false);
    }
  }

  function handleJumpManualPath() {
    const target = pathDraft.trim();
    if (!target) {
      setEditingPath(false);
      return;
    }
    void loadDirectory(target);
  }

  function handleConfirmSelection() {
    if (!canConfirm || !effectivePath) return;
    onSelect(effectivePath);
  }

  if (!open) return null;

  const surfaceCls = isDay
    ? "border-[#0f172a]/12 bg-white text-[#0f172a] shadow-[0_28px_72px_rgba(15,23,42,0.22)]"
    : "border-white/12 bg-[#0f1117] text-white shadow-[0_28px_72px_rgba(0,0,0,0.78)]";
  const borderCls = isDay ? "border-[#0f172a]/10" : "border-white/10";
  const subtleCls = isDay ? "text-[#64748b]" : "text-zinc-400";
  const sidebarBg = isDay ? "bg-[#f8fafc]" : "bg-[#131620]";
  const btnOutlineCls = isDay
    ? "border-[#0f172a]/14 bg-white text-[#0f172a] hover:bg-[#f1f5f9]"
    : "border-white/14 bg-[#181b25] text-white hover:bg-[#212533]";

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${
        isDay ? "bg-[#0b152c]/45" : "bg-black/75"
      }`}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pilih Folder Proyek"
        onClick={(e) => e.stopPropagation()}
        style={{ contain: "layout style" }}
        className={`flex h-[min(590px,86vh)] w-full max-w-3xl flex-col overflow-hidden rounded-[22px] border ${surfaceCls}`}
      >
        {/* Header */}
        <div className={`flex items-center justify-between gap-3 border-b px-5 py-3.5 ${borderCls}`}>
          <div className="flex items-center gap-2.5">
            <span
              className={`grid h-8 w-8 place-items-center rounded-xl border ${
                isDay
                  ? "border-[#0f172a]/10 bg-[#f1f5f9] text-[#0f172a]"
                  : "border-white/12 bg-[#181b25] text-white"
              }`}
            >
              <FolderOpen className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-display text-[15px] font-bold leading-tight">
                Pilih Folder Proyek
              </h2>
              <p className={`text-[11.5px] ${subtleCls}`}>
                Klik sekali untuk memilih, klik ganda untuk masuk ke dalam folder
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pemilih folder"
            className={`grid h-8 w-8 place-items-center rounded-full border transition ${btnOutlineCls}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Toolbar (Up + Breadcrumb / Editable Path + New Folder) */}
        <div className={`flex flex-wrap items-center gap-2 border-b px-4 py-2.5 ${borderCls}`}>
          <button
            type="button"
            disabled={!parentDir || loading}
            onClick={() => parentDir && void loadDirectory(parentDir)}
            title="Naik ke folder induk"
            aria-label="Naik ke folder induk"
            className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg border transition disabled:opacity-35 ${btnOutlineCls}`}
          >
            <ArrowUp className="h-4 w-4" />
          </button>

          {editingPath ? (
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <input
                ref={pathInputRef}
                type="text"
                value={pathDraft}
                onChange={(e) => setPathDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleJumpManualPath();
                  }
                }}
                placeholder="Tempel path folder, mis. D:\PROJECTS\aplikasi-saya"
                className={`h-8 min-w-0 flex-1 rounded-lg border px-2.5 font-mono text-xs outline-none ${
                  isDay
                    ? "border-[#0f172a]/30 bg-white text-[#0f172a]"
                    : "border-white/25 bg-[#161924] text-white"
                }`}
              />
              <button
                type="button"
                onClick={handleJumpManualPath}
                className={`h-8 shrink-0 rounded-lg px-3 text-xs font-semibold transition ${
                  isDay
                    ? "bg-[#0f172a] text-white hover:bg-[#1e293b]"
                    : "bg-white text-[#090b10] hover:bg-zinc-200"
                }`}
              >
                Buka
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingPath(false);
                  setPathDraft(currentDir);
                }}
                className={`h-8 shrink-0 rounded-lg border px-2.5 text-xs font-medium transition ${btnOutlineCls}`}
              >
                Batal
              </button>
            </div>
          ) : (
            <div
              className={`flex h-8 min-w-0 flex-1 items-center justify-between gap-1 overflow-hidden rounded-lg border px-2 ${
                isDay
                  ? "border-[#0f172a]/12 bg-[#f8fafc]"
                  : "border-white/12 bg-[#161924]"
              }`}
            >
              <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto py-0.5 text-xs">
                {breadcrumbs.map((crumb, idx) => (
                  <div key={crumb.path} className="flex shrink-0 items-center gap-0.5">
                    {idx > 0 && <ChevronRight className={`h-3 w-3 ${subtleCls}`} />}
                    <button
                      type="button"
                      onClick={() => void loadDirectory(crumb.path)}
                      className={`rounded-md px-1.5 py-0.5 font-mono text-[11.5px] transition ${
                        idx === breadcrumbs.length - 1
                          ? isDay
                            ? "font-bold text-[#0f172a]"
                            : "font-bold text-white"
                          : isDay
                            ? "text-[#475569] hover:bg-white hover:text-[#0f172a]"
                            : "text-zinc-400 hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      {crumb.label}
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setPathDraft(currentDir);
                  setEditingPath(true);
                }}
                title="Ketik atau tempel path secara langsung"
                aria-label="Edit path manual"
                className={`grid h-6 w-6 shrink-0 place-items-center rounded-md transition ${
                  isDay
                    ? "text-[#64748b] hover:bg-white hover:text-[#0f172a]"
                    : "text-zinc-400 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Pencil className="h-3 w-3" />
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={!currentDir || loading}
            onClick={() => {
              setCreatingFolder((v) => !v);
              setNewFolderName("");
              setError("");
            }}
            className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition disabled:opacity-40 ${btnOutlineCls}`}
          >
            <FolderPlus className="h-3.5 w-3.5" />
            <span>Folder Baru</span>
          </button>
        </div>

        {/* Inline New Folder Creator */}
        {creatingFolder && (
          <div
            className={`flex flex-wrap items-center gap-2 border-b px-4 py-2.5 ${borderCls} ${
              isDay ? "bg-[#f8fafc]" : "bg-[#141722]"
            }`}
          >
            <FolderPlus className={`h-4 w-4 shrink-0 ${subtleCls}`} />
            <input
              ref={newFolderInputRef}
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleCreateFolder();
                }
              }}
              placeholder="Nama folder baru (mis. proyek-kasir-baru)..."
              className={`h-8 min-w-[200px] flex-1 rounded-lg border px-2.5 text-xs outline-none ${
                isDay
                  ? "border-[#0f172a]/20 bg-white text-[#0f172a]"
                  : "border-white/20 bg-[#0f1117] text-white"
              }`}
            />
            <button
              type="button"
              disabled={mkdirBusy || !newFolderName.trim()}
              onClick={() => void handleCreateFolder()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#16a34a] px-3 text-xs font-semibold text-white transition hover:bg-[#15803d] disabled:opacity-45"
            >
              {mkdirBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              <span>Buat &amp; Masuk</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCreatingFolder(false);
                setNewFolderName("");
              }}
              className={`h-8 rounded-lg border px-2.5 text-xs font-medium transition ${btnOutlineCls}`}
            >
              Batal
            </button>
          </div>
        )}

        {/* Error strip */}
        {error && (
          <div
            className={`border-b px-4 py-2 text-xs font-medium ${borderCls} ${
              isDay ? "bg-[#fef2f2] text-[#0f172a]" : "bg-[#2a1216] text-white"
            }`}
          >
            {error}
          </div>
        )}

        {/* Main 2-Pane Body */}
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          {/* Left Quick Access & Drives Sidebar */}
          <aside
            className={`flex shrink-0 flex-row gap-1 overflow-x-auto border-b p-2.5 sm:w-44 sm:flex-col sm:overflow-y-auto sm:border-b-0 sm:border-r ${borderCls} ${sidebarBg}`}
          >
            {quickPlaces.length > 0 && (
              <div className="flex shrink-0 flex-row gap-1 sm:flex-col">
                <span
                  className={`hidden px-2 pb-1 pt-0.5 font-mono text-[10px] font-bold uppercase tracking-wider sm:block ${subtleCls}`}
                >
                  Pintasan
                </span>
                {quickPlaces.map((place) => {
                  const active = currentDir.toLowerCase() === place.path.toLowerCase();
                  return (
                    <button
                      key={place.id}
                      type="button"
                      onClick={() => void loadDirectory(place.path)}
                      className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition ${
                        active
                          ? isDay
                            ? "bg-[#0f172a] font-semibold text-white"
                            : "bg-white font-semibold text-[#090b10]"
                          : isDay
                            ? "text-[#334155] hover:bg-white hover:text-[#0f172a]"
                            : "text-zinc-300 hover:bg-white/[0.07] hover:text-white"
                      }`}
                    >
                      <QuickPlaceIcon kind={place.kind} />
                      <span className="truncate">{place.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {drives.length > 0 && (
              <div className="flex shrink-0 flex-row gap-1 sm:mt-3 sm:flex-col">
                <span
                  className={`hidden px-2 pb-1 pt-0.5 font-mono text-[10px] font-bold uppercase tracking-wider sm:block ${subtleCls}`}
                >
                  Drive
                </span>
                {drives.map((drv) => {
                  const active = currentDir.toLowerCase() === drv.path.toLowerCase();
                  return (
                    <button
                      key={drv.id}
                      type="button"
                      onClick={() => void loadDirectory(drv.path)}
                      className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition ${
                        active
                          ? isDay
                            ? "bg-[#0f172a] font-semibold text-white"
                            : "bg-white font-semibold text-[#090b10]"
                          : isDay
                            ? "text-[#334155] hover:bg-white hover:text-[#0f172a]"
                            : "text-zinc-300 hover:bg-white/[0.07] hover:text-white"
                      }`}
                    >
                      <HardDrive className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{drv.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </aside>

          {/* Right Folder List */}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {/* Search Filter */}
            <div className={`border-b px-3.5 py-2 ${borderCls}`}>
              <div className="relative">
                <Search className={`pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${subtleCls}`} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={`Cari dari ${folders.length} folder di direktori ini...`}
                  className={`h-8 w-full rounded-lg border pl-8 pr-3 text-xs outline-none ${
                    isDay
                      ? "border-[#0f172a]/12 bg-[#f8fafc] text-[#0f172a] placeholder-[#64748b] focus:border-[#0f172a]/35 focus:bg-white"
                      : "border-white/10 bg-[#151822] text-white placeholder-zinc-500 focus:border-white/30"
                  }`}
                />
              </div>
            </div>

            {/* Directory Contents */}
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              {loading ? (
                <div className={`flex h-full items-center justify-center gap-2 text-xs ${subtleCls}`}>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Memuat folder...</span>
                </div>
              ) : filteredFolders.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                  <FolderOpen className={`mb-2 h-7 w-7 opacity-50 ${subtleCls}`} />
                  <p className="text-xs font-semibold">
                    {searchQuery.trim()
                      ? `Tidak ada folder bernama "${searchQuery.trim()}"`
                      : "Tidak ada subfolder di dalam direktori ini"}
                  </p>
                  <p className={`mt-1 text-[11.5px] ${subtleCls}`}>
                    {searchQuery.trim()
                      ? "Coba kata kunci lain atau buat folder baru."
                      : "Folder ini kosong dan siap dipakai sebagai folder proyek baru."}
                  </p>
                </div>
              ) : (
                <div className="space-y-0.5">
                  {filteredFolders.map((item) => {
                    const isSelected = selectedFolder?.path === item.path;
                    return (
                      <div
                        key={item.path}
                        onClick={() => setSelectedFolder(item)}
                        onDoubleClick={() => void loadDirectory(item.path)}
                        className={`group flex cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs transition ${
                          isSelected
                            ? "bg-[#16a34a] font-semibold text-white"
                            : isDay
                              ? "text-[#0f172a] hover:bg-[#f1f5f9]"
                              : "text-white hover:bg-white/[0.06]"
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          <Folder
                            className={`h-4 w-4 shrink-0 ${
                              isSelected
                                ? "text-white"
                                : isDay
                                  ? "text-[#334155]"
                                  : "text-zinc-300"
                            }`}
                          />
                          <span className="truncate">{item.name}</span>
                          {item.hasPlanforge && (
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                                isSelected
                                  ? "bg-white/20 text-white"
                                  : isDay
                                    ? "bg-[#0f172a] text-white"
                                    : "bg-white/14 text-white"
                              }`}
                            >
                              PlanForge
                            </span>
                          )}
                          {!item.hasPlanforge && item.hasPackageJson && (
                            <span
                              className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                                isSelected
                                  ? "border-white/30 bg-white/15 text-white"
                                  : isDay
                                    ? "border-[#0f172a]/14 bg-white text-[#475569]"
                                    : "border-white/14 bg-white/[0.04] text-zinc-300"
                              }`}
                            >
                              Node/JS
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void loadDirectory(item.path);
                          }}
                          title={`Masuk ke folder ${item.name}`}
                          className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                            isSelected
                              ? "bg-white/20 text-white hover:bg-white/30"
                              : isDay
                                ? "text-[#475569] opacity-80 hover:bg-white hover:text-[#0f172a] group-hover:opacity-100"
                                : "text-zinc-400 opacity-80 hover:bg-white/10 hover:text-white group-hover:opacity-100"
                          }`}
                        >
                          <span>Buka</span>
                          <ChevronRight className="h-3 w-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          className={`flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 ${borderCls} ${sidebarBg}`}
        >
          <div className="min-w-0 flex-1">
            <span className={`block font-mono text-[10px] uppercase tracking-wider ${subtleCls}`}>
              {selectedFolder ? "Folder dipilih" : canSelectCurrent ? "Folder aktif" : "Pilih subfolder proyek"}
            </span>
            <p className="truncate font-mono text-xs font-semibold" title={effectivePath}>
              {effectivePath || "-"}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {onOpenOsExplorer && (
              <button
                type="button"
                disabled={openingOsExplorer}
                onClick={onOpenOsExplorer}
                title="Buka dialog File Explorer bawaan OS"
                className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[11.5px] font-medium transition disabled:opacity-45 ${btnOutlineCls}`}
              >
                {openingOsExplorer ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ExternalLink className="h-3.5 w-3.5" />
                )}
                <span>Explorer OS</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className={`h-9 rounded-full border px-4 text-xs font-semibold transition ${btnOutlineCls}`}
            >
              Batal
            </button>

            <button
              type="button"
              disabled={!canConfirm}
              onClick={handleConfirmSelection}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#16a34a] px-4 text-xs font-semibold text-white transition hover:bg-[#15803d] disabled:opacity-40"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Pilih Folder Ini</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
