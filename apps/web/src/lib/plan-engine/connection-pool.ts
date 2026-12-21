import { isLocalLoopbackUrl, PROVIDERS, type ProviderId } from "../ai/providers.ts";

export interface PlanningConnection {
  provider: ProviderId;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface BackupConnection extends PlanningConnection {
  id: string;
  primaryModel: string;
}

export type RoutingMode = "primary" | "fallback" | "round-robin";

export class PlanningRouter {
  private cursor = new Map<string, number>();
  private cooldown = new Map<string, number>();

  async request(
    primary: PlanningConnection, backups: BackupConnection[], mode: RoutingMode,
    send: (connection: PlanningConnection) => Promise<Response>,
    onAttempt: (label: string) => void
  ): Promise<Response> {
    const primaryModelKey = primary.model.trim();
    const candidates = [{ ...primary, id: "primary" }, ...(mode === "primary" ? [] : backups.filter(
      b =>
        b.primaryModel.trim() === primaryModelKey &&
        b.model.trim() &&
        (b.provider !== "custom" || b.baseUrl.trim()) &&
        (b.apiKey.trim() || !PROVIDERS[b.provider].needsKey || (b.provider === "custom" && isLocalLoopbackUrl(b.baseUrl)))
    ))];
    const start = mode === "round-robin" ? this.cursor.get(primaryModelKey) || 0 : 0;
    let last: Response | undefined;
    for (let n = 0; n < candidates.length; n++) {
      const index = (start + n) % candidates.length;
      const connection = candidates[index];
      if ((this.cooldown.get(connection.id) || 0) > Date.now()) continue;
      onAttempt(connection.provider + " / " + connection.model);
      const res = await send(connection);
      if (res.ok) {
        this.cursor.set(primaryModelKey, (index + 1) % candidates.length);
        return res;
      }
      if (res.status !== 402 && res.status !== 429 && res.status !== 413) return res;
      const body = await res.clone().json().catch(() => null);
      if (body?.upstreamStatus !== res.status) return res;
      const hint = res.headers.get("retry-after");
      const until = hint && !Number.isNaN(Number(hint)) ? Date.now() + Number(hint) * 1000 : Date.parse(hint || "");
      this.cooldown.set(connection.id, res.status === 402 ? Infinity : until || Date.now() + 60_000);
      last = res;
    }
    if (last) return last;
    throw new Error("Semua koneksi untuk model ini sedang menunggu kuota. Periksa saldo atau coba lagi setelah batas provider pulih.");
  }
}
