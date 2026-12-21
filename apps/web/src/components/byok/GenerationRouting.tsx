"use client";

import { PROVIDERS, type ProviderId } from "../../lib/ai/providers";
import type { BackupConnection, RoutingMode } from "../../lib/plan-engine/connection-pool";
import type { ByokConfig } from "../types";

export function GenerationRouting({ config, onChange, inputClass }: {
  config: ByokConfig;
  onChange: (next: ByokConfig) => void;
  inputClass: string;
}) {
  const rows = config.backups || [];
  const mode = config.routingMode || "primary";
  const style = "block w-full px-2 py-1 text-sm " + inputClass;
  function update(id: string, values: Partial<BackupConnection>) {
    onChange({ ...config, backups: rows.map(row => row.id === id ? { ...row, ...values } : row) });
  }
  function add() {
    onChange({ ...config, backups: [...rows, {
      id: crypto.randomUUID(), provider: config.provider, baseUrl: config.baseUrl,
      apiKey: "", primaryModel: config.stageModels.prd, model: config.stageModels.prd
    }] });
  }
  return <details className="rounded-xl border border-current/15 p-3 text-sm" open={Boolean(config.outputLimit) || mode !== "primary"}>
    <summary className="cursor-pointer font-medium">
      Batas token &amp; koneksi planning
      {config.outputLimit ? ` (batas aktif: ${config.outputLimit} tok)` : " (otomatis: 4.096 tok/bagian PRD)"}
    </summary>
    <div className="mt-3 grid gap-3">
      <div className="grid gap-1">
        <label className="grid gap-1">
          <span>Batas output per permintaan</span>
          <div className="flex items-center gap-2">
            <input className={style} type="number" min="1" step="1" placeholder="Otomatis (4096/bagian PRD)" value={config.outputLimit ?? ""}
              onChange={e => { const n = e.target.valueAsNumber; onChange({ ...config, outputLimit: Number.isSafeInteger(n) && n > 0 ? n : undefined }); }} />
            {config.outputLimit && (
              <button type="button" className="shrink-0 rounded-lg border border-current/25 px-2.5 py-1 text-xs font-medium"
                onClick={() => onChange({ ...config, outputLimit: undefined })}>
                Reset otomatis
              </button>
            )}
          </div>
        </label>
        <p className="text-xs opacity-75">
          Kosongkan untuk default 4.096 token per bagian PRD (12.288 tahap lain). Nilai ini tetap aktif saat ganti model sampai direset.
        </p>
        {config.outputLimit && config.outputLimit < 2048 && (
          <p className="text-xs font-medium text-amber-500">
            Perhatian: batas {config.outputLimit} token cukup ketat — model reasoning dapat kehabisan token sebelum menulis JSON.
          </p>
        )}
      </div>
      <label>Pemilihan koneksi
        <select className={style} value={mode} onChange={e => onChange({ ...config, routingMode: e.target.value as RoutingMode })}>
          <option value="primary">Utama saja</option><option value="fallback">Cadangan saat 402 / 429</option>
          <option value="round-robin">Bergiliran per permintaan</option>
        </select>
      </label>
      {mode !== "primary" && <>
        <p>Koneksi yang diisi di bawah dapat memakai kuota atau saldo provider sesuai tarif model tujuan. Key tambahan berlaku selama halaman ini terbuka.</p>
        {rows.map((row, i) => <fieldset key={row.id} className="grid gap-2 rounded border border-current/20 p-2">
          <legend>Koneksi tambahan {i + 1}</legend>
          <label>Provider<select className={style} value={row.provider} onChange={e => {
            const provider = e.target.value as ProviderId;
            update(row.id, { provider, baseUrl: provider === "custom" ? "" : PROVIDERS[provider].baseUrl, apiKey: "" });
          }}>{Object.values(PROVIDERS).filter(p => p.id !== "demo").map(p => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
          {row.provider === "custom" && <label>Base URL gateway / 9Router<input className={style} value={row.baseUrl}
            onChange={e => update(row.id, { baseUrl: e.target.value, apiKey: "" })} placeholder="https://gateway.example/v1" /></label>}
          <label>Untuk model utama<input className={style} value={row.primaryModel} onChange={e => update(row.id, { primaryModel: e.target.value })} /></label>
          <label>ID model tujuan yang diizinkan<input className={style} value={row.model} onChange={e => update(row.id, { model: e.target.value })} /></label>
          {PROVIDERS[row.provider].needsKey && <label>API key koneksi ini<input type="password" autoComplete="off" className={style} value={row.apiKey} onChange={e => update(row.id, { apiKey: e.target.value })} /></label>}
          <button type="button" onClick={() => onChange({ ...config, backups: rows.filter(item => item.id !== row.id) })}>Hapus koneksi</button>
        </fieldset>)}
        <button type="button" onClick={add}>Tambah koneksi</button>
      </>}
    </div>
  </details>;
}
