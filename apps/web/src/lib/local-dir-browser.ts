import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { validateSafeProjectPath } from "./security.ts";

export interface FolderEntryItem {
  name: string;
  path: string;
  hasPlanforge: boolean;
  hasPackageJson: boolean;
  isHidden: boolean;
}

export interface QuickPlaceItem {
  id: string;
  label: string;
  path: string;
  kind: "home" | "desktop" | "documents" | "downloads" | "drive";
}

export interface BreadcrumbItem {
  label: string;
  path: string;
}

export interface DirectoryListingResult {
  currentDir: string;
  parentDir: string | null;
  canSelectCurrent: boolean;
  breadcrumbs: BreadcrumbItem[];
  folders: FolderEntryItem[];
  drives: QuickPlaceItem[];
  quickPlaces: QuickPlaceItem[];
}

const SKIP_SYSTEM_DIRS = new Set([
  "$recycle.bin",
  "$winreagent",
  "system volume information",
  "recovery",
  "config.msi",
  "msocache",
  "perflogs",
  "documents and settings",
  "pagefile.sys",
  "hiberfil.sys",
  "node_modules",
  ".git"
]);

const RESERVED_WIN_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;
const ILLEGAL_FOLDER_CHARS = /[<>:"/\\|?*\x00-\x1f]/;

/**
 * Joins runtime-only local filesystem paths without triggering Next.js NFT
 * build-time static file tracing against the developer's home directory.
 */
function runtimeChildPath(parent: string, child: string): string {
  const sep = path.sep;
  const trimmed = parent.endsWith(sep) || parent.endsWith("/") ? parent : `${parent}${sep}`;
  return path.resolve(`${trimmed}${child}`);
}

function getRuntimeHomeDir(): string {
  const envHome = process.env.USERPROFILE || process.env.HOME;
  return (envHome && envHome.trim()) || os.homedir();
}

export function validateNewFolderName(rawName: string): {
  ok: boolean;
  name: string;
  reason?: string;
} {
  const name = rawName.trim();
  if (!name) {
    return { ok: false, name: "", reason: "Nama folder tidak boleh kosong." };
  }
  if (name.length > 120) {
    return { ok: false, name: "", reason: "Nama folder terlalu panjang (maksimal 120 karakter)." };
  }
  if (name === "." || name === ".." || name.includes("..")) {
    return { ok: false, name: "", reason: "Nama folder tidak boleh mengandung titik ganda (..)." };
  }
  if (ILLEGAL_FOLDER_CHARS.test(name) || /[.\s]$/.test(name)) {
    return {
      ok: false,
      name: "",
      reason: 'Nama folder mengandung karakter terlarang (< > : " / \\ | ? *) atau diakhiri titik.'
    };
  }
  if (RESERVED_WIN_NAMES.test(name)) {
    return { ok: false, name: "", reason: "Nama folder menggunakan kata tercadang sistem Windows." };
  }
  return { ok: true, name };
}

export function listLocalDrives(): QuickPlaceItem[] {
  if (process.platform !== "win32") {
    return [{ id: "drive-root", label: "/", path: "/", kind: "drive" }];
  }
  const drives: QuickPlaceItem[] = [];
  for (const letter of "CDEFGHIJKLMNOPQRSTUVWXYZ") {
    const root = `${letter}:\\`;
    try {
      if (fs.existsSync(root)) {
        drives.push({
          id: `drive-${letter.toLowerCase()}`,
          label: `Drive (${letter}:)`,
          path: root,
          kind: "drive"
        });
      }
    } catch {
      // ignore unmounted / inaccessible drives
    }
  }
  return drives;
}

export function listQuickPlaces(): QuickPlaceItem[] {
  const home = getRuntimeHomeDir();
  const candidates: Array<{
    id: string;
    label: string;
    dir: string;
    kind: QuickPlaceItem["kind"];
  }> = [
    { id: "home", label: "Home", dir: home, kind: "home" },
    { id: "desktop", label: "Desktop", dir: runtimeChildPath(home, "Desktop"), kind: "desktop" },
    { id: "documents", label: "Documents", dir: runtimeChildPath(home, "Documents"), kind: "documents" },
    { id: "downloads", label: "Downloads", dir: runtimeChildPath(home, "Downloads"), kind: "downloads" }
  ];

  const places: QuickPlaceItem[] = [];
  const seen = new Set<string>();
  for (const c of candidates) {
    try {
      if (c.dir && !seen.has(c.dir.toLowerCase()) && fs.existsSync(c.dir) && fs.statSync(c.dir).isDirectory()) {
        seen.add(c.dir.toLowerCase());
        places.push({ id: c.id, label: c.label, path: c.dir, kind: c.kind });
      }
    } catch {
      // skip inaccessible standard folder
    }
  }
  return places;
}

export function resolveBrowseDir(rawDir?: string): string {
  const fallback = getRuntimeHomeDir() || process.cwd();
  const clean = (rawDir || "").trim().replace(/^["']|["']$/g, "");
  if (!clean || clean.includes("\0")) return fallback;

  const isWinAbs = /^[a-zA-Z]:([\\/]|$)/.test(clean);
  const isPosixAbs = clean.startsWith("/");
  if (!isWinAbs && !isPosixAbs) return fallback;

  const normalizedInput = /^[a-zA-Z]:$/.test(clean) ? `${clean}\\` : clean;
  let candidate = path.resolve(normalizedInput);

  // Walk up to nearest existing directory if user typed a not-yet-created path
  for (let i = 0; i < 6; i++) {
    try {
      if (fs.existsSync(candidate)) {
        const st = fs.statSync(candidate);
        if (st.isDirectory()) return candidate;
        return path.dirname(candidate);
      }
    } catch {
      // step up
    }
    const parent = path.dirname(candidate);
    if (!parent || parent === candidate) break;
    candidate = parent;
  }

  return fallback;
}

export function buildBreadcrumbs(dirPath: string): BreadcrumbItem[] {
  const resolved = path.resolve(dirPath);
  const parsed = path.parse(resolved);
  const root = parsed.root;
  const crumbs: BreadcrumbItem[] = [
    {
      label: root.endsWith("\\") ? root.slice(0, -1) : root || "/",
      path: root
    }
  ];

  const rest = resolved.slice(root.length);
  const segments = rest.split(/[\\/]+/).filter(Boolean);
  let acc = root;
  for (const seg of segments) {
    acc = path.join(acc, seg);
    crumbs.push({ label: seg, path: acc });
  }
  return crumbs;
}

export function listDirectoryFolders(rawDir?: string, showHidden = false): DirectoryListingResult {
  const currentDir = resolveBrowseDir(rawDir);
  const parsed = path.parse(currentDir);
  const parentDir = currentDir === parsed.root ? null : path.dirname(currentDir);
  const canSelectCurrent = validateSafeProjectPath(currentDir).ok;

  const folders: FolderEntryItem[] = [];
  try {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const lower = entry.name.toLowerCase();
      if (SKIP_SYSTEM_DIRS.has(lower)) continue;
      const isHidden = entry.name.startsWith(".") || entry.name.startsWith("$");
      if (isHidden && !showHidden) continue;

      const fullPath = runtimeChildPath(currentDir, entry.name);
      let hasPlanforge = false;
      let hasPackageJson = false;
      try {
        const pfMarker = [".plan", "forge"].join("");
        const pkgMarker = ["package", ".json"].join("");
        hasPlanforge = fs.existsSync(runtimeChildPath(fullPath, pfMarker));
        hasPackageJson = fs.existsSync(runtimeChildPath(fullPath, pkgMarker));
      } catch {
        // ignore permission error on subfolder probe
      }
      folders.push({
        name: entry.name,
        path: fullPath,
        hasPlanforge,
        hasPackageJson,
        isHidden
      });
    }
  } catch {
    // unreadable directory returns empty folder list cleanly
  }

  folders.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }));

  return {
    currentDir,
    parentDir,
    canSelectCurrent,
    breadcrumbs: buildBreadcrumbs(currentDir),
    folders,
    drives: listLocalDrives(),
    quickPlaces: listQuickPlaces()
  };
}

export function createSubFolder(
  parentDirRaw: string,
  folderNameRaw: string
): { ok: true; path: string } | { ok: false; error: string } {
  const nameCheck = validateNewFolderName(folderNameRaw);
  if (!nameCheck.ok) {
    return { ok: false, error: nameCheck.reason || "Nama folder tidak valid." };
  }

  const parentDir = resolveBrowseDir(parentDirRaw);
  const targetPath = runtimeChildPath(parentDir, nameCheck.name);
  const pathCheck = validateSafeProjectPath(targetPath);
  if (!pathCheck.ok) {
    return { ok: false, error: pathCheck.reason || "Lokasi folder tidak diizinkan." };
  }

  if (fs.existsSync(pathCheck.normalized)) {
    return { ok: false, error: `Folder "${nameCheck.name}" sudah ada di lokasi ini.` };
  }

  try {
    fs.mkdirSync(pathCheck.normalized, { recursive: false });
    return { ok: true, path: pathCheck.normalized };
  } catch (err) {
    return {
      ok: false,
      error: `Gagal membuat folder baru: ${err instanceof Error ? err.message : String(err)}`
    };
  }
}
