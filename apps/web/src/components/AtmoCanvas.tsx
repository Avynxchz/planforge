"use client";

import type { PlanForgeTheme } from "@/lib/theme-context";

interface AtmoCanvasProps {
  mode: "home" | "generating" | "workspace";
  theme?: PlanForgeTheme;
  paused?: boolean;
}

/**
 * Dual-theme atmospheric backdrop for PlanForge:
 * - Day (Home): Sunlit cerulean sky & cumulus clouds (Foundable-inspired)
 * - Night (Home): Obsidian night sky, moonlit clouds, subtle monochrome grid, and vertical
 *   silver-platinum aurora shaft (Aurora Dashboard-inspired)
 * - Workspace / Generating: Smoothly veils into high-contrast slate/obsidian backdrop so
 *   all studio & hub panels remain sharp and legible.
 */
export function AtmoCanvas({ mode, theme = "day", paused = false }: AtmoCanvasProps) {
  const isHome = mode === "home";
  const isNight = theme === "night";

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      {/* Base sky fallback gradient */}
      <div
        className="absolute inset-0 transition-colors duration-700"
        style={{
          background: isNight
            ? "linear-gradient(180deg, #040508 0%, #070911 55%, #0a0e1a 100%)"
            : isHome
              ? "linear-gradient(180deg, #4f94f5 0%, #6eabfa 48%, #9acafa 82%, #cbe4fe 100%)"
              : "linear-gradient(180deg, #0b152c 0%, #091124 55%, #070d1c 100%)"
        }}
      />

      {/* Daylight Sky & Sunlit Clouds Layer */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/sky-clouds-bg.jpg"
        alt=""
        className={`absolute inset-0 h-full w-full object-cover object-bottom transition-all duration-700 ${
          paused ? "" : "pf-mist-drift"
        } ${
          isNight
            ? "opacity-0 scale-105"
            : isHome
              ? "opacity-100 scale-[1.02]"
              : "opacity-22 scale-105 saturate-75"
        }`}
      />

      {/* Nocturnal Sky & Moonlit Clouds Layer (matching horizon composition for seamless morph!) */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/night-clouds-bg.jpg"
        alt=""
        className={`absolute inset-0 h-full w-full object-cover object-bottom transition-all duration-700 ${
          paused ? "" : "pf-mist-drift"
        } ${
          isNight
            ? isHome
              ? "opacity-95 scale-[1.02]"
              : "opacity-30 scale-105"
            : "opacity-0 scale-105"
        }`}
      />

      {isHome && !isNight && (
        /* Daylight sunlit atmospheric sheen */
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 72% 48% at 50% 34%, rgba(255, 255, 255, 0.16), transparent 68%), linear-gradient(180deg, rgba(61, 130, 240, 0.18) 0%, transparent 28%, transparent 78%, rgba(255, 255, 255, 0.12) 100%)"
          }}
        />
      )}

      {isHome && isNight && (
        /* Aurora Dashboard monochrome grid + vertical silver-platinum light shaft */
        <>
          <div className="pf-aurora-grid absolute inset-0 opacity-90" />
          <div
            className="pf-aurora-beam absolute left-1/2 -top-10 h-[72vh] w-[min(1120px,96vw)] -translate-x-1/2 opacity-90"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(ellipse 75% 58% at 50% 44%, transparent 38%, rgba(4, 5, 8, 0.56) 100%)"
            }}
          />
        </>
      )}

      {!isHome && (
        /* High-contrast workspace scrim */
        <>
          <div
            className="absolute inset-0 transition-opacity duration-500"
            style={{
              background: isNight
                ? "linear-gradient(180deg, rgba(5, 6, 10, 0.86) 0%, rgba(5, 6, 10, 0.92) 60%, rgba(4, 5, 8, 0.96) 100%)"
                : "linear-gradient(180deg, rgba(10, 20, 42, 0.88) 0%, rgba(8, 15, 33, 0.93) 55%, rgba(6, 11, 25, 0.96) 100%)"
            }}
          />
          <div className="pf-blueprint-grid absolute inset-0 opacity-65" />
        </>
      )}
    </div>
  );
}
