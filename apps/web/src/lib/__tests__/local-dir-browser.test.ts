import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  buildBreadcrumbs,
  createSubFolder,
  listDirectoryFolders,
  validateNewFolderName
} from "../local-dir-browser.ts";

test("local-dir-browser: validates folder names and blocks traversal or illegal Windows chars", () => {
  assert.equal(validateNewFolderName("aplikasi-kasir-v2").ok, true);
  assert.equal(validateNewFolderName("Proyek Baru 2026").ok, true);

  assert.equal(validateNewFolderName("").ok, false);
  assert.equal(validateNewFolderName("..").ok, false);
  assert.equal(validateNewFolderName("../escape").ok, false);
  assert.equal(validateNewFolderName("foo/bar").ok, false);
  assert.equal(validateNewFolderName("foo\\bar").ok, false);
  assert.equal(validateNewFolderName("bad:name").ok, false);
  assert.equal(validateNewFolderName("CON").ok, false);
  assert.equal(validateNewFolderName("ending-dot.").ok, false);
});

test("local-dir-browser: lists folders, detects .planforge/package.json, builds breadcrumbs, and creates subfolder", () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "pf-dir-browser-"));
  try {
    const appDir = path.join(tmpRoot, "kasir-app");
    const pfDir = path.join(tmpRoot, "connected-app");
    const nmDir = path.join(tmpRoot, "node_modules");
    fs.mkdirSync(appDir);
    fs.writeFileSync(path.join(appDir, "package.json"), "{}", "utf8");
    fs.mkdirSync(path.join(pfDir, ".planforge"), { recursive: true });
    fs.mkdirSync(nmDir);

    const listing = listDirectoryFolders(tmpRoot);
    assert.equal(listing.currentDir, path.resolve(tmpRoot));
    assert.equal(listing.canSelectCurrent, true);
    assert.ok(listing.breadcrumbs.length >= 2);
    assert.ok(listing.drives.length >= 1);

    // node_modules must be filtered out; kasir-app & connected-app present with accurate flags
    const names = listing.folders.map((f) => f.name);
    assert.deepEqual(names, ["connected-app", "kasir-app"]);
    assert.equal(listing.folders[0].hasPlanforge, true);
    assert.equal(listing.folders[1].hasPackageJson, true);

    // Create subfolder safely
    const created = createSubFolder(tmpRoot, "proyek-baru-ok");
    assert.equal(created.ok, true);
    if (created.ok) {
      assert.equal(fs.existsSync(created.path), true);
      const crumbs = buildBreadcrumbs(created.path);
      assert.equal(crumbs[crumbs.length - 1].label, "proyek-baru-ok");
      assert.equal(crumbs[crumbs.length - 1].path, created.path);
    }

    // Duplicate subfolder cleanly rejected
    const dup = createSubFolder(tmpRoot, "proyek-baru-ok");
    assert.equal(dup.ok, false);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
