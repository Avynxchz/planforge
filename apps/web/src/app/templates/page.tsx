"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AtmoCanvas } from "@/components/AtmoCanvas";
import { TemplatesHubView } from "@/components/hubs/TemplatesHubView";
import { usePlanForgeTheme } from "@/lib/theme-context";

export default function TemplatesCatalogPage() {
  const { theme } = usePlanForgeTheme();
  const isDay = theme === "day";

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden">
      <AtmoCanvas mode="workspace" theme={theme} daySurfaceReady />
      <main className="relative z-10 mx-auto max-w-[1380px] px-5 py-10">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p
              className={`font-mono text-[11px] font-semibold uppercase tracking-[0.14em] ${
                isDay ? "text-[#2563eb]" : "text-slate-400"
              }`}
            >
              PlanForge v2 · Starter Catalog
            </p>
            <h1
              className={`font-display mt-1 text-2xl font-bold tracking-tight ${
                isDay ? "text-[#0f172a]" : "text-white"
              }`}
            >
              Official Starter Blueprints
            </h1>
          </div>
          <Link
            href="/"
            className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition ${
              isDay
                ? "border-[#0f172a]/[0.10] bg-white text-[#0f172a] hover:bg-[#f8fafc]"
                : "border-white/14 bg-[#10121a] text-white hover:bg-white/10"
            }`}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Buka PlanForge Studio</span>
          </Link>
        </div>

        <TemplatesHubView surfaceTone={isDay ? "day" : "night"} />
      </main>
    </div>
  );
}
