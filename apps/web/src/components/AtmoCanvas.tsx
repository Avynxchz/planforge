"use client";

import { memo } from "react";
import type { PlanForgeTheme } from "@/lib/theme-context";

interface AtmoCanvasProps {
  mode: "home" | "generating" | "workspace";
  theme?: PlanForgeTheme;
  daySurfaceReady?: boolean;
  paused?: boolean;
}

/**
 * High-FPS Dual-Theme Atmospheric Backdrop:
 * - Home (Day): Crisp static sunlit sky & cumulus clouds (Foundable-inspired)
 * - Home (Night): Static moonlit clouds + zero-blur layered radial silver aurora beam
 * - Studio / Hubs: Pure lightweight CSS atmospheric gradients + hairline grid (0 bitmap
 *   compositing overhead during scrolling and tab switches).
 */
export const AtmoCanvas = memo(function AtmoCanvas({
  mode,
  theme = "day",
  daySurfaceReady = false
}: AtmoCanvasProps) {
  const isHome = mode === "home";
  const isNight = theme === "night";
  const isDayStudio = !isHome && !isNight && daySurfaceReady;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
      style={{ contain: "strict" }}
    >
      {/* Base sky / canvas gradient */}
      <div
        className="absolute inset-0 transition-colors duration-500"
        style={{
          background: isNight
            ? "linear-gradient(180deg, #040508 0%, #070911 55%, #0a0e1a 100%)"
            : isHome
              ? "linear-gradient(180deg, #4f94f5 0%, #6eabfa 48%, #9acafa 82%, #cbe4fe 100%)"
              : isDayStudio
                ? "linear-gradient(180deg, #eef4ff 0%, #f5f8fe 44%, #f8fafc 100%)"
                : "linear-gradient(180deg, #0b152c 0%, #091124 55%, #070d1c 100%)"
        }}
      />

      {/* Home-only High-Res Sky & Cloud Backdrops (static -> cached once in GPU VRAM!) */}
      {isHome && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/sky-clouds-bg.jpg"
            alt=""
            decoding="async"
            className={`absolute inset-0 h-full w-full object-cover object-bottom transition-opacity duration-500 ${
              isNight ? "pointer-events-none invisible opacity-0" : "visible opacity-100"
            }`}
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/night-clouds-bg.jpg"
            alt=""
            decoding="async"
            className={`absolute inset-0 h-full w-full object-cover object-bottom transition-opacity duration-500 ${
              isNight ? "visible opacity-95" : "pointer-events-none invisible opacity-0"
            }`}
          />
        </>
      )}

      {isHome && !isNight && (
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 72% 48% at 50% 34%, rgba(255, 255, 255, 0.16), transparent 68%), linear-gradient(180deg, rgba(61, 130, 240, 0.16) 0%, transparent 28%, transparent 78%, rgba(255, 255, 255, 0.10) 100%)"
          }}
        />
      )}

      {isHome && isNight && (
        <>
          <div className="pf-aurora-grid absolute inset-0 opacity-90" />
          <div className="pf-aurora-beam absolute left-1/2 -top-10 h-[72vh] w-[min(1120px,96vw)] -translate-x-1/2 opacity-95" />
          <div
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(ellipse 75% 58% at 50% 44%, transparent 38%, rgba(4, 5, 8, 0.56) 100%)"
            }}
          />
        </>
      )}

      {!isHome && isDayStudio && (
        <>
          <div
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(ellipse 76% 42% at 50% 0%, rgba(191, 219, 254, 0.34) 0%, transparent 64%)"
            }}
          />
          <div className="pf-day-studio-grid absolute inset-0 opacity-75" />
        </>
      )}

      {!isHome && !isDayStudio && (
        <>
          <div
            className="absolute inset-0"
            style={{
              background: isNight
                ? "radial-gradient(ellipse 68% 36% at 50% 0%, rgba(255, 255, 255, 0.05) 0%, transparent 62%)"
                : "radial-gradient(ellipse 68% 36% at 50% 0%, rgba(59, 130, 246, 0.09) 0%, transparent 62%)"
            }}
          />
          <div
            className={`absolute inset-0 ${
              isNight ? "pf-aurora-grid opacity-70" : "pf-blueprint-grid opacity-60"
            }`}
          />
        </>
      )}
    </div>
  );
});
