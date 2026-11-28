import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { NextResponse } from "next/server";
import { isLocalFsBridgeAllowed } from "@/lib/security";

export const runtime = "nodejs";

const execFileAsync = promisify(execFile);

/**
 * Builds a PowerShell script that opens the modern Windows 10/11 File Explorer
 * folder picker via native Vista+ COM IFileDialog (FOS_PICKFOLDERS), giving users
 * Quick Access, editable address bar, search, and New Folder — instead of the
 * legacy WinForms FolderBrowserDialog tree view.
 */
function buildWindowsModernFolderPickerScript(): string {
  return [
    "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
    "$ErrorActionPreference = 'Stop'",
    "Add-Type -AssemblyName System.Windows.Forms",
    "[System.Windows.Forms.Application]::EnableVisualStyles()",
    "",
    "$csCode = @'",
    "using System;",
    "using System.Runtime.InteropServices;",
    "",
    "public static class PlanForgeModernFolderPicker {",
    "  private const uint FOS_PICKFOLDERS = 0x00000020;",
    "  private const uint FOS_FORCEFILESYSTEM = 0x00000040;",
    "  private const uint FOS_PATHMUSTEXIST = 0x00000800;",
    "  private const uint FOS_NOCHANGEDIR = 0x00000008;",
    "  private const uint SIGDN_FILESYSPATH = 0x80058000;",
    "  private const int ERROR_CANCELLED = unchecked((int)0x800704C7);",
    "",
    '  [ComImport, Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")]',
    "  private class FileOpenDialogCom {}",
    "",
    '  [ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]',
    "  private interface IFileDialog {",
    "    [PreserveSig] int Show(IntPtr parent);",
    "    void SetFileTypes(uint cFileTypes, IntPtr rgFilterSpec);",
    "    void SetFileTypeIndex(uint iFileType);",
    "    void GetFileTypeIndex(out uint piFileType);",
    "    void Advise(IntPtr pfde, out uint pdwCookie);",
    "    void Unadvise(uint dwCookie);",
    "    void SetOptions(uint fos);",
    "    void GetOptions(out uint pfos);",
    "    void SetDefaultFolder(IShellItem psi);",
    "    void SetFolder(IShellItem psi);",
    "    void GetFolder(out IShellItem ppsi);",
    "    void GetCurrentSelection(out IShellItem ppsi);",
    "    void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string pszName);",
    "    void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string pszName);",
    "    void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string pszTitle);",
    "    void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string pszText);",
    "    void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string pszLabel);",
    "    void GetResult(out IShellItem ppsi);",
    "    void AddPlace(IShellItem psi, int alignment);",
    "    void SetDefaultExtension([MarshalAs(UnmanagedType.LPWStr)] string pszDefaultExtension);",
    "    void Close(int hr);",
    "    void SetClientGuid(ref Guid guid);",
    "    void ClearClientData();",
    "    void SetFilter(IntPtr pFilter);",
    "  }",
    "",
    '  [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]',
    "  private interface IShellItem {",
    "    void BindToHandler(IntPtr pbc, ref Guid bhid, ref Guid riid, out IntPtr ppv);",
    "    void GetParent(out IShellItem ppsi);",
    "    void GetDisplayName(uint sigdnName, [MarshalAs(UnmanagedType.LPWStr)] out string ppszName);",
    "    void GetAttributes(uint sfgaoMask, out uint psfgaoAttribs);",
    "    void Compare(IShellItem psi, uint hint, out int piOrder);",
    "  }",
    "",
    '  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = true)]',
    "  private static extern int SHCreateItemFromParsingName(",
    "    [MarshalAs(UnmanagedType.LPWStr)] string pszPath,",
    "    IntPtr pbc,",
    "    ref Guid riid,",
    "    [MarshalAs(UnmanagedType.Interface)] out IShellItem ppv",
    "  );",
    "",
    "  public static string ShowPicker(IntPtr ownerHwnd, string initialDir, string title, string okLabel) {",
    "    IFileDialog dlg = (IFileDialog)new FileOpenDialogCom();",
    "    try {",
    "      uint opts;",
    "      dlg.GetOptions(out opts);",
    "      dlg.SetOptions(opts | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST | FOS_NOCHANGEDIR);",
    "      if (!string.IsNullOrEmpty(title)) dlg.SetTitle(title);",
    "      if (!string.IsNullOrEmpty(okLabel)) dlg.SetOkButtonLabel(okLabel);",
    "",
    "      if (!string.IsNullOrEmpty(initialDir)) {",
    "        Guid iid = typeof(IShellItem).GUID;",
    "        IShellItem folder;",
    "        if (SHCreateItemFromParsingName(initialDir, IntPtr.Zero, ref iid, out folder) == 0 && folder != null) {",
    "          try {",
    "            dlg.SetFolder(folder);",
    "          } finally {",
    "            Marshal.ReleaseComObject(folder);",
    "          }",
    "        }",
    "      }",
    "",
    "      int hr = dlg.Show(ownerHwnd);",
    '      if (hr == ERROR_CANCELLED) return "";',
    "      if (hr != 0) Marshal.ThrowExceptionForHR(hr);",
    "",
    "      IShellItem result;",
    "      dlg.GetResult(out result);",
    '      if (result == null) return "";',
    "      try {",
    "        string selectedPath;",
    "        result.GetDisplayName(SIGDN_FILESYSPATH, out selectedPath);",
    '        return selectedPath ?? "";',
    "      } finally {",
    "        Marshal.ReleaseComObject(result);",
    "      }",
    "    } finally {",
    "      Marshal.ReleaseComObject(dlg);",
    "    }",
    "  }",
    "}",
    "'@",
    "",
    "$owner = New-Object System.Windows.Forms.Form",
    "$owner.TopMost = $true",
    "$owner.Opacity = 0",
    "$owner.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::None",
    "$owner.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen",
    "$owner.Width = 1",
    "$owner.Height = 1",
    "$owner.ShowInTaskbar = $false",
    "",
    "try {",
    "  $owner.Show()",
    "  $owner.Activate()",
    '  $initDir = if ($env:PF_INIT_DIR -and (Test-Path -LiteralPath $env:PF_INIT_DIR)) { $env:PF_INIT_DIR } else { "" }',
    "  try {",
    "    Add-Type -TypeDefinition $csCode -Language CSharp",
    "    $picked = [PlanForgeModernFolderPicker]::ShowPicker(",
    "      $owner.Handle,",
    "      $initDir,",
    '      "Pilih Folder Proyek - PlanForge",',
    '      "Pilih Folder"',
    "    )",
    "    if ($picked) {",
    "      Write-Output $picked",
    "      [Console]::Out.Flush()",
    "    }",
    "  } catch {",
    "    $dlg = New-Object System.Windows.Forms.FolderBrowserDialog",
    '    $dlg.Description = "Pilih folder proyek untuk dihubungkan ke PlanForge"',
    "    $dlg.UseDescriptionForTitle = $true",
    "    $dlg.ShowNewFolderButton = $true",
    "    if ($initDir) { $dlg.SelectedPath = $initDir }",
    "    $res = $dlg.ShowDialog($owner)",
    "    if ($res -eq [System.Windows.Forms.DialogResult]::OK) {",
    "      Write-Output $dlg.SelectedPath",
    "      [Console]::Out.Flush()",
    "    }",
    "  }",
    "} finally {",
    "  try { $owner.Close(); $owner.Dispose() } catch {}",
    "  [Environment]::Exit(0)",
    "}"
  ].join("\r\n");
}

function resolveInitialDir(rawPath: string): string {
  const cleaned = rawPath.trim();
  if (!cleaned || cleaned.includes("\0") || !path.isAbsolute(cleaned)) return "";
  if (fs.existsSync(cleaned)) {
    try {
      return fs.statSync(cleaned).isDirectory() ? cleaned : path.dirname(cleaned);
    } catch {
      return "";
    }
  }
  const parent = path.dirname(cleaned);
  if (parent && parent !== cleaned && fs.existsSync(parent)) {
    return parent;
  }
  return "";
}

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
        initialDir = resolveInitialDir(body.initialDir);
      }
    } catch {
      // optional empty body
    }

    if (process.platform === "win32") {
      const tmpScript = path.join(
        os.tmpdir(),
        `planforge-folder-picker-${crypto.randomBytes(6).toString("hex")}.ps1`
      );
      try {
        fs.writeFileSync(tmpScript, buildWindowsModernFolderPickerScript(), "utf8");
        const { stdout } = await execFileAsync(
          "powershell.exe",
          [
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-WindowStyle",
            "Hidden",
            "-STA",
            "-File",
            tmpScript
          ],
          {
            timeout: 120000,
            encoding: "utf8",
            env: { ...process.env, PF_INIT_DIR: initialDir }
          }
        );
        const picked = stdout.trim();
        if (!picked) return NextResponse.json({ ok: true, cancelled: true, path: "" });
        return NextResponse.json({ ok: true, cancelled: false, path: picked });
      } finally {
        try {
          if (fs.existsSync(tmpScript)) fs.unlinkSync(tmpScript);
        } catch {
          // ignore temp cleanup failure
        }
      }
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
