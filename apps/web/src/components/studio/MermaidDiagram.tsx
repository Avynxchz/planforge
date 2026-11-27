"use client";

import { memo, useEffect, useId, useState } from "react";
import {
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  Maximize2,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut
} from "lucide-react";
import { useTransientFlag } from "@/lib/use-transient-flag";
import type { StudioSurfaceTone } from "../workspace/WorkspaceHeader";

function sanitizeSvgMarkup(svg: string): string {
  return String(svg || "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript:/gi, "");
}

let lastMermaidTone: "day" | "night" | null = null;
let renderQueue: Promise<unknown> = Promise.resolve();

function renderMermaidSvg(id: string, code: string, isDay: boolean): Promise<string> {
  const tone: "day" | "night" = isDay ? "day" : "night";
  const job = renderQueue.then(async () => {
    const mod = await import("mermaid");
    const mermaid = mod.default;
    if (lastMermaidTone !== tone) {
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: "base",
        fontFamily: '"Plus Jakarta Sans", "Inter", system-ui, sans-serif',
        themeVariables: isDay
          ? {
              darkMode: false,
              background: "#ffffff",
              primaryColor: "#eff6ff",
              primaryTextColor: "#0f172a",
              primaryBorderColor: "#2563eb",
              secondaryColor: "#f8fafc",
              secondaryTextColor: "#334155",
              secondaryBorderColor: "#10b981",
              tertiaryColor: "#f1f5f9",
              lineColor: "#2563eb",
              textColor: "#0f172a",
              actorBkg: "#eff6ff",
              actorBorder: "#2563eb",
              actorTextColor: "#0f172a",
              actorLineColor: "#94a3b8",
              signalColor: "#1d4ed8",
              signalTextColor: "#0f172a",
              noteBkgColor: "#ecfdf5",
              noteBorderColor: "#10b981",
              noteTextColor: "#065f46",
              attributeBackgroundColorOdd: "#ffffff",
              attributeBackgroundColorEven: "#f8fafc"
            }
          : {
              darkMode: true,
              background: "#0a0c12",
              primaryColor: "#141824",
              primaryTextColor: "#f8fafc",
              primaryBorderColor: "#38bdf8",
              secondaryColor: "#11141e",
              secondaryTextColor: "#cbd5e1",
              secondaryBorderColor: "#34d399",
              tertiaryColor: "#0e111a",
              lineColor: "#38bdf8",
              textColor: "#f8fafc",
              actorBkg: "#141824",
              actorBorder: "#38bdf8",
              actorTextColor: "#f8fafc",
              actorLineColor: "#475569",
              signalColor: "#38bdf8",
              signalTextColor: "#f8fafc",
              noteBkgColor: "#0f1d1b",
              noteBorderColor: "#34d399",
              noteTextColor: "#d1fae5",
              attributeBackgroundColorOdd: "#10131c",
              attributeBackgroundColorEven: "#151926"
            }
      });
      lastMermaidTone = tone;
    }
    const { svg } = await mermaid.render(id, code);
    return sanitizeSvgMarkup(svg);
  });
  renderQueue = job.catch(() => {});
  return job;
}

export const MermaidDiagram = memo(function MermaidDiagram({
  title,
  subtitle,
  code,
  surfaceTone = "night",
  interactiveHint,
  entityNames,
  onEntityClick
}: {
  title: string;
  subtitle?: string;
  code: string;
  surfaceTone?: StudioSurfaceTone;
  interactiveHint?: string;
  entityNames?: string[];
  onEntityClick?: (entityName: string) => void;
}) {
  const isDay = surfaceTone === "day";
  const reactId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [svg, setSvg] = useState("");
  const [error, setError] = useState("");
  const [showCode, setShowCode] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [copied, triggerCopied] = useTransientFlag(1800);

  useEffect(() => {
    let active = true;
    const trimmed = code.trim();
    if (!trimmed) {
      setSvg("");
      setError("");
      return;
    }

    const renderId = `pfm_${reactId}_${isDay ? "d" : "n"}_${Math.random().toString(36).slice(2, 6)}`;
    setError("");
    renderMermaidSvg(renderId, trimmed, isDay)
      .then((rendered) => {
        if (active) setSvg(rendered);
      })
      .catch((err) => {
        if (active) {
          setSvg("");
          setError(err instanceof Error ? err.message : "Gagal merender diagram Mermaid.");
        }
      });

    return () => {
      active = false;
    };
  }, [code, reactId, isDay]);

  useEffect(() => {
    if (!fullscreen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setFullscreen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullscreen]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      triggerCopied(1800);
    } catch {
      // ignore clipboard error
    }
  }

  function handleDownloadSvg() {
    if (!svg) return;
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "diagram"}.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function handleSvgContainerClick(e: React.MouseEvent<HTMLDivElement>) {
    if (!onEntityClick || !entityNames?.length) return;
    const target = e.target as HTMLElement | null;
    if (!target) return;
    let cur: Element | null = target;
    let gatheredText = "";
    let hops = 0;
    while (cur && hops < 6) {
      const idAttr = (cur.getAttribute("id") || "").toLowerCase();
      const txt = (cur.textContent || "").toLowerCase();
      if (idAttr || txt) gatheredText = `${idAttr} ${txt}`;
      const match = entityNames.find((ent) => {
        const norm = ent.toLowerCase().replace(/[^a-z0-9_]/g, "");
        return (
          idAttr.includes(norm) ||
          idAttr.includes(ent.toLowerCase()) ||
          txt.trim() === ent.toLowerCase() ||
          txt.trim().startsWith(`${ent.toLowerCase()} `)
        );
      });
      if (match) {
        onEntityClick(match);
        return;
      }
      cur = cur.parentElement;
      hops++;
    }
    if (gatheredText) {
      const fallback = entityNames.find((ent) => gatheredText.includes(ent.toLowerCase()));
      if (fallback) onEntityClick(fallback);
    }
  }

  const dotCanvasStyle = {
    backgroundImage: isDay
      ? "radial-gradient(rgba(15,23,42,0.11) 1px, transparent 1px)"
      : "radial-gradient(rgba(255,255,255,0.09) 1px, transparent 1px)",
    backgroundSize: "18px 18px"
  };

  const ctrlBtnCls = isDay
    ? "rounded-lg p-1.5 text-[#475569] transition hover:bg-[#f1f5f9] hover:text-[#0f172a]"
    : "rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white";

  const pillBtnCls = isDay
    ? "inline-flex h-7 items-center gap-1 rounded-lg border border-[#0f172a]/[0.10] bg-white px-2 text-[11px] font-medium text-[#334155] transition hover:bg-[#f8fafc] hover:text-[#0f172a]"
    : "inline-flex h-7 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 text-[11px] font-medium text-slate-300 transition hover:bg-white/10 hover:text-white";

  const renderToolbar = (inModal = false) => (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5 ${
        isDay ? "border-[#0f172a]/[0.08] bg-[#f8fafc]" : "border-white/[0.08] bg-white/[0.02]"
      }`}
    >
      <div className="min-w-0">
        <h4 className={`text-xs font-semibold ${isDay ? "text-[#0f172a]" : "text-white"}`}>
          {title}
        </h4>
        {(subtitle || interactiveHint) && (
          <p className={`text-[11px] ${isDay ? "text-[#64748b]" : "text-slate-400"}`}>
            {subtitle}
            {subtitle && interactiveHint ? " · " : ""}
            {interactiveHint && (
              <span className={isDay ? "text-[#2563eb]" : "text-emerald-300"}>
                {interactiveHint}
              </span>
            )}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {!showCode && svg && (
          <>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))}
              title="Perkecil"
              className={ctrlBtnCls}
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span
              className={`min-w-[38px] text-center font-mono text-[10.5px] ${
                isDay ? "text-[#475569]" : "text-slate-400"
              }`}
            >
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))))}
              title="Perbesar"
              className={ctrlBtnCls}
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              title="Reset zoom"
              className={ctrlBtnCls}
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleDownloadSvg}
              title="Unduh SVG"
              className={pillBtnCls}
            >
              <Download className="h-3 w-3" />
              <span>SVG</span>
            </button>
            {!inModal && (
              <button
                type="button"
                onClick={() => setFullscreen(true)}
                title="Layar penuh"
                className={ctrlBtnCls}
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            )}
          </>
        )}

        <button type="button" onClick={() => setShowCode((v) => !v)} className={pillBtnCls}>
          {showCode ? <Eye className="h-3 w-3" /> : <Code2 className="h-3 w-3" />}
          <span>{showCode ? "Diagram" : "Kode"}</span>
        </button>

        <button type="button" onClick={() => void handleCopy()} className={pillBtnCls}>
          {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? "Tersalin" : "Salin"}</span>
        </button>

        {inModal && (
          <button
            type="button"
            onClick={() => setFullscreen(false)}
            aria-label="Tutup layar penuh"
            className={ctrlBtnCls}
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );

  const renderCanvas = (maxHeightCls: string) =>
    showCode || error ? (
      <div className="p-4">
        {error && (
          <p
            className={`mb-2 rounded-lg border px-3 py-1.5 text-[11px] ${
              isDay
                ? "border-amber-200 bg-amber-50 text-amber-800"
                : "border-amber-400/25 bg-amber-500/10 text-amber-200"
            }`}
          >
            Pratinjau SVG dilewati ({error}). Kode Mermaid tetap siap disalin:
          </p>
        )}
        <pre
          className={`max-h-80 overflow-auto rounded-xl border p-3 font-mono text-[11px] leading-relaxed ${
            isDay
              ? "border-[#0f172a]/[0.08] bg-[#f8fafc] text-[#0f172a]"
              : "border-white/8 bg-[#05060a] text-slate-300"
          }`}
        >
          {code}
        </pre>
      </div>
    ) : svg ? (
      <div
        className={`${maxHeightCls} overflow-auto p-5 ${onEntityClick ? "cursor-pointer" : ""}`}
        style={dotCanvasStyle}
        onClick={handleSvgContainerClick}
      >
        <div
          className="mermaid-svg-wrap origin-top-left transition-transform duration-150"
          style={{ transform: `scale(${zoom})`, width: `${100 / Math.min(1, zoom)}%` }}
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      </div>
    ) : (
      <div
        className={`flex h-36 items-center justify-center text-xs ${
          isDay ? "text-[#64748b]" : "text-slate-500"
        }`}
        style={dotCanvasStyle}
      >
        Merender diagram Mermaid...
      </div>
    );

  return (
    <>
      <div
        className={`overflow-hidden rounded-2xl border ${
          isDay
            ? "border-[#0f172a]/[0.09] bg-white"
            : "border-white/10 bg-[#080a0f]"
        }`}
        style={{ contain: "layout style" }}
      >
        {renderToolbar(false)}
        {renderCanvas("max-h-[460px]")}
      </div>

      {fullscreen && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-8 ${
            isDay ? "bg-[#0f172a]/40" : "bg-black/80"
          }`}
          onClick={() => setFullscreen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className={`flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-[22px] border ${
              isDay
                ? "border-[#0f172a]/[0.12] bg-white shadow-2xl"
                : "border-white/14 bg-[#0a0c12] shadow-2xl"
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            {renderToolbar(true)}
            {renderCanvas("max-h-[calc(90vh-56px)] flex-1")}
          </div>
        </div>
      )}
    </>
  );
});
