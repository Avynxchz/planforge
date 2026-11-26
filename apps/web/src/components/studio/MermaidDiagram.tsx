"use client";

import { useEffect, useId, useState } from "react";
import { Check, Code2, Copy, Eye, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { useTransientFlag } from "@/lib/use-transient-flag";

function sanitizeSvgMarkup(svg: string): string {
  return String(svg || "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript:/gi, "");
}

let mermaidReady = false;

async function renderMermaidSvg(id: string, code: string): Promise<string> {
  const mod = await import("mermaid");
  const mermaid = mod.default;
  if (!mermaidReady) {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: "base",
      fontFamily: '"Plus Jakarta Sans", "Inter", system-ui, sans-serif',
      themeVariables: {
        darkMode: true,
        background: "#0d0f18",
        primaryColor: "#1b1f33",
        primaryTextColor: "#f3f4f8",
        primaryBorderColor: "#8f9bff",
        secondaryColor: "#151929",
        secondaryTextColor: "#d6daf0",
        secondaryBorderColor: "#5eead4",
        tertiaryColor: "#121522",
        lineColor: "#8f9bff",
        textColor: "#f3f4f8",
        actorBkg: "#1b1f33",
        actorBorder: "#8f9bff",
        actorTextColor: "#f3f4f8",
        actorLineColor: "#4f567a",
        signalColor: "#9ba6ff",
        signalTextColor: "#f3f4f8",
        noteBkgColor: "#1c2138",
        noteBorderColor: "#5eead4",
        noteTextColor: "#e6ebff",
        attributeBackgroundColorOdd: "#131726",
        attributeBackgroundColorEven: "#191e31"
      }
    });
    mermaidReady = true;
  }
  const { svg } = await mermaid.render(id, code);
  return sanitizeSvgMarkup(svg);
}

export function MermaidDiagram({
  title,
  subtitle,
  code
}: {
  title: string;
  subtitle?: string;
  code: string;
}) {
  const reactId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [svg, setSvg] = useState("");
  const [error, setError] = useState("");
  const [showCode, setShowCode] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [copied, triggerCopied] = useTransientFlag(1800);

  useEffect(() => {
    let active = true;
    const trimmed = code.trim();
    if (!trimmed) {
      setSvg("");
      setError("");
      return;
    }

    const renderId = `pfm_${reactId}_${Math.random().toString(36).slice(2, 7)}`;
    setError("");
    renderMermaidSvg(renderId, trimmed)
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
  }, [code, reactId]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      triggerCopied(1800);
    } catch {
      // ignore clipboard error
    }
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0b0d16]/90">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5">
        <div>
          <h4 className="text-xs font-semibold text-white">{title}</h4>
          {subtitle && <p className="text-[11px] text-[#8d92a6]">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-1">
          {!showCode && svg && (
            <>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))}
                title="Perkecil"
                className="rounded-lg p-1.5 text-[#a5a8b8] transition hover:bg-white/10 hover:text-white"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-[40px] text-center font-mono text-[10.5px] text-[#8d92a6]">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.15).toFixed(2))))}
                title="Perbesar"
                className="rounded-lg p-1.5 text-[#a5a8b8] transition hover:bg-white/10 hover:text-white"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                title="Reset zoom"
                className="rounded-lg p-1.5 text-[#a5a8b8] transition hover:bg-white/10 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setShowCode((v) => !v)}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 text-[11px] text-[#a5a8b8] transition hover:bg-white/10 hover:text-white"
          >
            {showCode ? <Eye className="h-3 w-3" /> : <Code2 className="h-3 w-3" />}
            <span>{showCode ? "Diagram" : "Kode"}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 text-[11px] text-[#a5a8b8] transition hover:bg-white/10 hover:text-white"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
            <span>{copied ? "Tersalin" : "Salin"}</span>
          </button>
        </div>
      </div>

      {showCode || error ? (
        <div className="p-4">
          {error && (
            <p className="mb-2 rounded-lg border border-amber-400/25 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200">
              Pratinjau SVG dilewati ({error}). Kode Mermaid tetap siap disalin:
            </p>
          )}
          <pre className="max-h-80 overflow-auto rounded-xl border border-white/8 bg-black/40 p-3 font-mono text-[11px] leading-relaxed text-[#cfd4e6]">
            {code}
          </pre>
        </div>
      ) : svg ? (
        <div className="max-h-[460px] overflow-auto p-4">
          <div
            className="mermaid-svg-wrap origin-top-left transition-transform duration-150"
            style={{ transform: `scale(${zoom})`, width: `${100 / Math.min(1, zoom)}%` }}
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        </div>
      ) : (
        <div className="flex h-36 items-center justify-center text-xs text-[#6e7285]">
          Merender diagram Mermaid...
        </div>
      )}
    </div>
  );
}
