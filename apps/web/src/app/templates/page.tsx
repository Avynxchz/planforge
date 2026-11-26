"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AtmoCanvas } from "@/components/AtmoCanvas";
import { TemplatesHubView } from "@/components/hubs/TemplatesHubView";

export default function TemplatesCatalogPage() {
  return (
    <div className="relative min-h-screen w-full overflow-x-hidden">
      <AtmoCanvas mode="workspace" />
      <main className="relative z-10 mx-auto max-w-5xl px-5 py-10">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--accent)]">
              PlanForge v2 · Starter Catalog
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
              Official Starter Blueprints
            </h1>
          </div>
          <Link
            href="/"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/14 bg-[#0f1017]/80 px-3.5 text-xs font-medium text-white backdrop-blur-xl transition hover:border-white/25 hover:bg-white/12"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Buka PlanForge Studio</span>
          </Link>
        </div>

        <TemplatesHubView />
      </main>
    </div>
  );
}
