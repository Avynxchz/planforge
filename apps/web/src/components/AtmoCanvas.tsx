"use client";

interface AtmoCanvasProps {
  mode: "home" | "generating" | "workspace";
  paused?: boolean;
}

/**
 * Lightweight, zero-JS-loop architectural blueprint backdrop for PlanForge.
 * Replaces the old dithered sea/moon canvas to eliminate idle CPU/GPU cost
 * while establishing PlanForge's own engineering studio atmosphere.
 */
export function AtmoCanvas({ mode }: AtmoCanvasProps) {
  const opacityClass =
    mode === "home" ? "opacity-100" : mode === "generating" ? "opacity-75" : "opacity-45";

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-0 overflow-hidden transition-opacity duration-500 ${opacityClass}`}
    >
      {/* Base obsidian surface gradient */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 90% 60% at 50% -10%, rgba(143, 155, 255, 0.14), transparent 62%), radial-gradient(ellipse 65% 48% at 88% 12%, rgba(94, 234, 212, 0.08), transparent 60%), linear-gradient(180deg, #090b14 0%, #070811 55%, #06070d 100%)"
        }}
      />

      {/* Precision architectural blueprint grid */}
      <div className="pf-blueprint-grid absolute inset-0 opacity-85" />

      {/* Subtle architectural horizon rule */}
      <div
        className="absolute inset-x-0 top-[64%] h-px opacity-30"
        style={{
          background:
            "linear-gradient(90deg, transparent 5%, rgba(143, 155, 255, 0.25) 35%, rgba(94, 234, 212, 0.22) 65%, transparent 95%)"
        }}
      />

      {/* Soft edge vignette to keep focus centered on the workspace */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 50% 45%, transparent 45%, rgba(4, 5, 10, 0.65) 100%)"
        }}
      />
    </div>
  );
}
