import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { NextResponse } from "next/server";
import { isLocalFsBridgeAllowed } from "@/lib/security";

export const runtime = "nodejs";

const execFileAsync = promisify(execFile);

/**
 * Opens the native OS directory picker dialog on localhost so users can simply click & select
 * their project folder without manually typing paths. Disabled on public/cloud deployments.
 */
export async function POST(req: Request) {
  try {
    if (!isLocalFsBridgeAllowed(req)) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Pemilih folder lokal hanya tersedia saat PlanForge berjalan di komputer lokal (localhost). Untuk mode cloud, gunakan tombol Unduh Bundel .zip."
        },
        { status: 403 }
      );
    }

    let initialDir = "";
    try {
      const body = (await req.json()) as { initialDir?: string };
      if (body && typeof body.initialDir === "string") {
        const cleaned = body.initialDir.trim();
        if (cleaned && !cleaned.includes("\0") && path.isAbsolute(cleaned) && fs.existsSync(cleaned)) {
          initialDir = cleaned;
        }
      }
    } catch {
      // optional empty body
    }

    if (process.platform === "win32") {
      const psScript = [
        "Add-Type -AssemblyName System.Windows.Forms;",
        "[System.Windows.Forms.Application]::EnableVisualStyles();",
        "$owner = New-Object System.Windows.Forms.Form;",
        "$owner.TopMost = $true;",
        "$owner.StartPosition = 'CenterScreen';",
        "$owner.Width = 1; $owner.Height = 1; $owner.ShowInTaskbar = $false;",
        "$dlg = New-Object System.Windows.Forms.FolderBrowserDialog;",
        "$dlg.Description = 'Pilih folder proyek untuk dihubungkan ke PlanForge';",
        "$dlg.UseDescriptionForTitle = $true;",
        "$dlg.ShowNewFolderButton = $true;",
        "if ($env:PF_INIT_DIR -and (Test-Path -LiteralPath $env:PF_INIT_DIR)) { $dlg.SelectedPath = $env:PF_INIT_DIR }",
        "$res = $dlg.ShowDialog($owner);",
        "$owner.Dispose();",
        "if ($res -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $dlg.SelectedPath }"
      ].join(" ");

      const { stdout } = await execFileAsync(
        "powershell.exe",
        ["-NoProfile", "-STA", "-Command", psScript],
        {
          timeout: 120000,
          env: { ...process.env, PF_INIT_DIR: initialDir }
        }
      );
      const picked = stdout.trim();
      if (!picked) return NextResponse.json({ ok: true, cancelled: true, path: "" });
      return NextResponse.json({ ok: true, cancelled: false, path: picked });
    }

    if (process.platform === "darwin") {
      const { stdout } = await execFileAsync(
        "osascript",
        ["-e", 'POSIX path of (choose folder with prompt "Pilih folder proyek PlanForge")'],
        { timeout: 120000 }
      );
      const picked = stdout.trim().replace(/\/+$/, "");
      return NextResponse.json({ ok: true, cancelled: !picked, path: picked });
    }

    // Linux fallback (zenity)
    try {
      const { stdout } = await execFileAsync(
        "zenity",
        ["--file-selection", "--directory", "--title=Pilih folder proyek PlanForge"],
        { timeout: 120000 }
      );
      const picked = stdout.trim();
      return NextResponse.json({ ok: true, cancelled: !picked, path: picked });
    } catch {
      return NextResponse.json(
        { ok: false, error: "Dialog pemilih folder (zenity) tidak tersedia di OS ini. Silakan tempel path folder secara langsung." },
        { status: 501 }
      );
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // macOS osascript exits non-zero when user clicks Cancel (-128)
    if (/user canceled|-128/i.test(msg)) {
      return NextResponse.json({ ok: true, cancelled: true, path: "" });
    }
    return NextResponse.json({ ok: false, error: `Gagal membuka pemilih folder: ${msg}` }, { status: 500 });
  }
}
