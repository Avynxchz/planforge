import { buildErdMermaid, buildSequenceMermaid } from "./mermaid.ts";
import type { PlanBundle, PrdDoc, RoadmapDoc, TaskItem, TasksDoc } from "./schema.ts";

export interface FolderTreeNode {
  name: string;
  fullPath: string;
  isDir: boolean;
  purpose: string;
  children: FolderTreeNode[];
}

export function buildFolderTreeNodes(
  entries: Array<{ path: string; purpose?: string }>
): FolderTreeNode[] {
  const root: FolderTreeNode[] = [];

  for (const raw of entries || []) {
    const cleanPath = String(raw.path || "")
      .trim()
      .replace(/\\/g, "/")
      .replace(/^\/+|\/+$/g, "");
    if (!cleanPath) continue;

    const parts = cleanPath.split("/").filter(Boolean);
    let siblings = root;
    let acc = "";

    parts.forEach((part, idx) => {
      acc = acc ? `${acc}/${part}` : part;
      const isLast = idx === parts.length - 1;
      const explicitDir = String(raw.path || "").trim().endsWith("/");
      const isDir = !isLast || explicitDir || !part.includes(".");

      let existing = siblings.find((n) => n.name === part);
      if (!existing) {
        existing = {
          name: part,
          fullPath: acc,
          isDir,
          purpose: isLast ? String(raw.purpose || "").trim() : "",
          children: []
        };
        siblings.push(existing);
      } else {
        if (!isLast) existing.isDir = true;
        if (isLast && raw.purpose) existing.purpose = String(raw.purpose).trim();
      }
      siblings = existing.children;
    });
  }

  const sortNodes = (nodes: FolderTreeNode[]) => {
    nodes.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const node of nodes) {
      if (node.children.length) sortNodes(node.children);
    }
  };
  sortNodes(root);
  return root;
}

export function formatFolderTreeText(nodes: FolderTreeNode[], prefix = ""): string {
  const lines: string[] = [];
  nodes.forEach((node, idx) => {
    const isLast = idx === nodes.length - 1;
    const branch = isLast ? "`-- " : "|-- ";
    const label = `${node.name}${node.isDir ? "/" : ""}`;
    const comment = node.purpose ? `  # ${node.purpose}` : "";
    lines.push(`${prefix}${branch}${label}${comment}`);
    if (node.children.length) {
      const nextPrefix = `${prefix}${isLast ? "    " : "|   "}`;
      lines.push(formatFolderTreeText(node.children, nextPrefix));
    }
  });
  return lines.join("\n");
}

export interface RoadmapGraphNodeData extends Record<string, unknown> {
  kind: "root" | "milestone" | "feature";
  id: string;
  code: string;
  title: string;
  subtitle: string;
  phase?: string;
  effort?: string;
  priority?: string;
  doneTasks: number;
  totalTasks: number;
  milestoneId?: string;
  featureName?: string;
}

export interface RoadmapGraphSpec {
  nodes: Array<{
    id: string;
    type: "planNode";
    position: { x: number; y: number };
    data: RoadmapGraphNodeData;
  }>;
  edges: Array<{
    id: string;
    source: string;
    target: string;
    animated?: boolean;
  }>;
}

function normKey(value: string): string {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function matchesFeature(ref: string, feature: { name: string; id: string }): boolean {
  if (ref === feature.name || (feature.id && ref === feature.id)) return true;
  if (ref.length === feature.name.length) return false;
  return ref.length < feature.name.length ? feature.name.includes(ref) : ref.includes(feature.name);
}

export function matchTaskToFeature(
  task: TaskItem,
  feature: { id?: string; name: string }
): boolean {
  const tf = normKey(task.feature);
  if (!tf) return false;
  return matchesFeature(tf, { name: normKey(feature.name), id: normKey(feature.id || "") });
}

type Progress = { doneTasks: number; totalTasks: number };

function emptyProgress(): Progress {
  return { doneTasks: 0, totalTasks: 0 };
}

function addProgress(target: Progress, source: Progress) {
  target.doneTasks += source.doneTasks;
  target.totalTasks += source.totalTasks;
}

export function buildRoadmapGraphData(
  prd?: PrdDoc | null,
  roadmap?: RoadmapDoc | null,
  tasksDoc?: TasksDoc | null
): RoadmapGraphSpec {
  const tasks = tasksDoc?.tasks || [];
  const milestones = [...(roadmap?.milestones || [])].sort((a, b) => a.order - b.order);
  const features = prd?.features || [];

  // Normalization is shared only within this snapshot, including repeated task references.
  const normalized = new Map<string, string>();
  function keyOf(value: string): string {
    let key = normalized.get(value);
    if (key === undefined) {
      key = normKey(value);
      normalized.set(value, key);
    }
    return key;
  }
  const keys = features.map(f => ({ name: keyOf(f.name), id: keyOf(f.id || "") }));
  // Tasks with the same normalized label match exactly the same set of features.
  const groups = new Map<string, Progress & { direct: Map<string, Progress> }>();
  let totalDone = 0;
  for (const task of tasks) {
    const done = task.status === "selesai" ? 1 : 0;
    totalDone += done;
    const label = keyOf(task.feature);
    let group = groups.get(label);
    if (!group) {
      group = { ...emptyProgress(), direct: new Map() };
      groups.set(label, group);
    }
    group.totalTasks++;
    group.doneTasks += done;
    if (milestones.length) {
      const id = keyOf(task.milestone_ref);
      let direct = group.direct.get(id);
      if (!direct) {
        direct = emptyProgress();
        group.direct.set(id, direct);
      }
      direct.totalTasks++;
      direct.doneTasks += done;
    }
  }

  function countBlock(indices: number[], milestoneId?: string) {
    const milestone = emptyProgress();
    const counts = indices.map(emptyProgress);
    for (const [label, group] of groups) {
      let matched = false;
      if (label) {
        for (let i = 0; i < indices.length; i++) {
          if (!matchesFeature(label, keys[indices[i]])) continue;
          addProgress(counts[i], group);
          matched = true;
        }
      }
      // A feature match already includes every direct reference in this group.
      if (milestoneId !== undefined) {
        const included = matched ? group : group.direct.get(milestoneId);
        if (included) addProgress(milestone, included);
      }
    }
    return { milestone, counts };
  }

  const nodes: RoadmapGraphSpec["nodes"] = [];
  const edges: RoadmapGraphSpec["edges"] = [];

  // Map each feature to its parent milestone
  const assignedFeatureIndices = new Set<number>();
  const milestoneFeatureMap = new Map<string, number[]>();

  for (const m of milestones) {
    const refs = (m.feature_refs || []).map(keyOf);
    const matchedIndices: number[] = [];
    keys.forEach((key, idx) => {
      if (assignedFeatureIndices.has(idx)) return;
      if (refs.some(r => matchesFeature(r, key))) {
        matchedIndices.push(idx);
        assignedFeatureIndices.add(idx);
      }
    });
    milestoneFeatureMap.set(m.id, matchedIndices);
  }

  // Attach any unassigned features to the first milestone (or directly to root if no milestones)
  features.forEach((_f, idx) => {
    if (assignedFeatureIndices.has(idx)) return;
    if (milestones.length > 0) {
      const targetM = milestones[Math.min(milestones.length - 1, idx % milestones.length)];
      const list = milestoneFeatureMap.get(targetM.id) || [];
      list.push(idx);
      milestoneFeatureMap.set(targetM.id, list);
      assignedFeatureIndices.add(idx);
    }
  });

  const FEATURE_ROW_H = 112;
  const MILESTONE_GAP = 36;
  let currentY = 20;

  const milestoneYCenters: number[] = [];

  if (milestones.length > 0) {
    for (const m of milestones) {
      const fIndices = milestoneFeatureMap.get(m.id) || [];
      const rowCount = Math.max(1, fIndices.length);
      const blockHeight = rowCount * FEATURE_ROW_H;
      const mY = currentY + (blockHeight - 96) / 2;
      milestoneYCenters.push(mY);

      const { milestone, counts } = countBlock(fIndices, keyOf(m.id));

      const mNodeId = `ms-${m.id}`;
      nodes.push({
        id: mNodeId,
        type: "planNode",
        position: { x: 320, y: Math.round(mY) },
        data: {
          kind: "milestone",
          id: m.id,
          code: m.id,
          title: m.title,
          subtitle: m.outcome || `${fIndices.length} fitur terkait`,
          effort: m.effort,
          ...milestone,
          milestoneId: m.id
        }
      });

      edges.push({
        id: `e-root-${mNodeId}`,
        source: "root-project",
        target: mNodeId,
        animated: milestone.doneTasks > 0 && milestone.doneTasks < milestone.totalTasks
      });

      fIndices.forEach((fi, localIdx) => {
        const feat = features[fi];
        const fNodeId = `feat-${feat.id || fi}`;
        const progress = counts[localIdx];
        const fY = currentY + localIdx * FEATURE_ROW_H;

        nodes.push({
          id: fNodeId,
          type: "planNode",
          position: { x: 670, y: Math.round(fY) },
          data: {
            kind: "feature",
            id: feat.id || `F-${String(fi + 1).padStart(3, "0")}`,
            code: feat.id || `F-${String(fi + 1).padStart(3, "0")}`,
            title: feat.name,
            subtitle: feat.summary || feat.goal || "Fitur inti produk",
            phase: feat.phase,
            priority: feat.priority,
            ...progress,
            milestoneId: m.id,
            featureName: feat.name
          }
        });

        edges.push({
          id: `e-${mNodeId}-${fNodeId}`,
          source: mNodeId,
          target: fNodeId,
          animated: progress.doneTasks > 0 && progress.doneTasks < progress.totalTasks
        });
      });

      currentY += blockHeight + MILESTONE_GAP;
    }
  } else {
    // Fallback if roadmap has no milestones yet but features exist
    const { counts } = countBlock(features.map((_, i) => i));
    features.forEach((feat, fi) => {
      const fNodeId = `feat-${feat.id || fi}`;
      const fY = currentY + fi * FEATURE_ROW_H;
      milestoneYCenters.push(fY);

      nodes.push({
        id: fNodeId,
        type: "planNode",
        position: { x: 360, y: Math.round(fY) },
        data: {
          kind: "feature",
          id: feat.id || `F-${String(fi + 1).padStart(3, "0")}`,
          code: feat.id || `F-${String(fi + 1).padStart(3, "0")}`,
          title: feat.name,
          subtitle: feat.summary || feat.goal || "Fitur inti produk",
          phase: feat.phase,
          priority: feat.priority,
          ...counts[fi],
          featureName: feat.name
        }
      });

      edges.push({
        id: `e-root-${fNodeId}`,
        source: "root-project",
        target: fNodeId
      });
    });
  }

  const rootY =
    milestoneYCenters.length > 0
      ? Math.round((milestoneYCenters[0] + milestoneYCenters[milestoneYCenters.length - 1]) / 2)
      : 40;

  nodes.unshift({
    id: "root-project",
    type: "planNode",
    position: { x: 16, y: rootY },
    data: {
      kind: "root",
      id: "root-project",
      code: "PROYEK",
      title: prd?.project_name || "Rencana Proyek",
      subtitle: `${milestones.length} milestone · ${features.length} fitur`,
      doneTasks: totalDone,
      totalTasks: tasks.length
    }
  });

  return { nodes, edges };
}

function clipSopExcerpt(md: string | undefined, maxChars = 650): string {
  const clean = String(md || "").trim();
  if (!clean) return "";
  if (clean.length <= maxChars) return clean;
  return clean.slice(0, maxChars).trimEnd() + "\n...(lihat lengkap di .planforge/SOP.md)";
}

export function exportSopToMarkdown(prd?: PrdDoc | null, projectName?: string): string {
  const name = (projectName || prd?.project_name || "Proyek PlanForge").trim();
  const storageMode = prd?.storage_mode || "database";
  const sop = prd?.blueprint_sop;
  const isClientOnly = storageMode === "local_storage" || storageMode === "stateless";

  const defaultFiveLaws = [
    "### 5 Hukum Wajib Pro-Builder",
    "- **1. Single Source of Truth**: gunakan satu definisi tipe/skema/konstanta bersama agar kontrak antar modul tidak pernah desinkron.",
    "- **2. Validasi Ketat di Batas Sistem**: validasi seluruh input user, parameter API, dan payload eksternal memakai skema eksplisit; tolak data cacat dengan pesan jelas (400/422).",
    isClientOnly
      ? "- **3. Integritas State Lokal & Idempotency**: gunakan key berversi, parsing JSON aman dalam try/catch, dan cegah double-submit aksi utama."
      : "- **3. Transaksi Atomik & Idempotency**: lindungi mutasi stok/booking/pembayaran dengan transaksi database, constraint unik/CHECK, dan angka uang berbasis INTEGER tanpa float.",
    "- **4. Larangan Silent Catch**: dilarang menelan error diam-diam (`catch {}` tanpa log/feedback); setiap kegagalan wajib memberi status jelas dan jalur pemulihan.",
    "- **5. Disiplin Ponytail**: utamakan API native browser/Node, nol dependensi menganggur di `package.json`, dan kode sesingkat serta sejelas mungkin."
  ].join("\n");

  const lines: string[] = [
    `# SOP & Blueprint Teknis — ${name}`,
    "",
    `> Dokumen acuan wajib agen eksekutor PlanForge V3 | Mode Storage terkunci: \`${storageMode}\``,
    "",
    "## 1. 5 Hukum Wajib SOP Pro-Builder",
    sop?.pro_builder_sop_md?.trim() || defaultFiveLaws,
    ""
  ];

  if (sop?.stack_rationale_md?.trim()) {
    lines.push("## 2. Rasionalisasi Tech Stack & Batas Skala", sop.stack_rationale_md.trim(), "");
  }

  lines.push(
    "## 3. Gembok Database & Integritas Data",
    sop?.database_locks_md?.trim() ||
      (isClientOnly
        ? "- Aplikasi berjalan client-only (`" +
          storageMode +
          "`): jangan membuat migrasi database server atau route API backend. Validasi skema state lokal saat baca/tulis dan pulihkan otomatis bila JSON lokal korup."
        : "- Gunakan constraint PK, FK, UNIQUE, dan CHECK di level database untuk mencegah duplikasi/bentrok data, gunakan transaksi atomik untuk mutasi stok/jadwal, dan simpan nominal uang sebagai INTEGER."),
    ""
  );

  lines.push(
    "## 4. Aturan Siklus Status (State Machine)",
    sop?.state_machine_md?.trim() ||
      "- Definisikan status siklus hidup entitas inti secara eksplisit dan tolak setiap transisi status ilegal di sisi bisnis/server dengan kode error jelas (409/422).",
    ""
  );

  lines.push(
    "## 5. Kontrak 5 Kondisi Layar (UI/UX States)",
    sop?.ui_states_contract_md?.trim() ||
      [
        "- **Loading**: tampilkan skeleton/indikator muat jujur tanpa layout shift.",
        "- **Empty**: tampilkan pesan informatif dan tombol CTA awal yang jelas.",
        "- **Populated**: hierarki data bersih, angka sejajar (`tabular-nums`), dan 0 orphan wrap di desktop.",
        "- **Error**: tampilkan pesan kegagalan yang ramah disertai tombol Coba Lagi.",
        "- **Offline / Double-Submit Guard**: kunci tombol submit selama proses berjalan dan lindungi dari klik ganda."
      ].join("\n"),
    ""
  );

  lines.push(
    "## 6. Matriks Konflik & Skenario Batas (Edge / Race Conditions)",
    sop?.conflict_matrix_md?.trim() ||
      "- Uji minimal 1 skenario batas/konflik (input kosong, klik ganda cepat, akses tidak sah, atau data bentrok) pada setiap alur utama sebelum menandai task selesai.",
    ""
  );

  lines.push(
    "## 7. Rencana Rollback & Pemulihan Aman",
    sop?.rollback_plan_md?.trim() ||
      "- Pastikan setiap perubahan skema/konfigurasi memiliki langkah mundur aman, skrip seed/reset terisolasi untuk lingkungan dev, dan backup sebelum migrasi destruktif.",
    ""
  );

  return lines.join("\n").trim() + "\n";
}

export function buildCopyableTaskPrompt(
  task: TaskItem,
  prd?: PrdDoc | null,
  targetAgent = "Antigravity"
): string {
  const lines: string[] = [];
  lines.push(`# Tugas ${task.id}: ${task.title}`);
  if (prd?.project_name) {
    lines.push(`Proyek: ${prd.project_name}`);
  }
  lines.push(
    `Fitur: ${task.feature} | Milestone: ${task.milestone_ref} | Layer: ${task.layer} | Prioritas: ${task.priority} | Target Agen: ${targetAgent}`
  );
  if (prd?.storage_mode) {
    lines.push(`Mode Storage Terkunci: ${prd.storage_mode}`);
  }
  if (prd?.starter_note && prd.starter_note.toLowerCase() !== "tidak ada") {
    lines.push(`Starter Stack Lock: ${prd.starter_note}`);
  }
  lines.push("");

  if (task.agent_prompt && task.agent_prompt.trim().length > 20) {
    lines.push("## Resep Eksekusi Agen");
    lines.push(task.agent_prompt.trim());
    lines.push("");
  } else if (task.description) {
    lines.push("## Deskripsi Tugas");
    lines.push(task.description.trim());
    lines.push("");
  }

  if (task.files_or_areas.length > 0) {
    lines.push("## File / Area Kerja");
    for (const file of task.files_or_areas) {
      lines.push(`- \`${file}\``);
    }
    lines.push("");
  }

  if (prd) {
    const taskFeatKey = normKey(task.feature);
    const matchingApis = (prd.api_contracts || []).filter(
      (a) =>
        task.layer === "integration" ||
        normKey(a.feature_ref) === taskFeatKey ||
        (taskFeatKey && normKey(a.feature_ref).includes(taskFeatKey))
    );
    const selectedApis = (matchingApis.length ? matchingApis : task.layer === "api" ? prd.api_contracts || [] : []).slice(0, 6);
    const selectedTables =
      task.layer === "data" || task.layer === "api" || task.layer === "integration"
        ? (prd.data_schema || []).slice(0, 5)
        : [];
    const selectedLocal =
      prd.storage_mode === "local_storage" || prd.storage_mode === "hybrid"
        ? (prd.local_storage_schema || []).slice(0, 4)
        : [];

    if (selectedApis.length > 0 || selectedTables.length > 0 || selectedLocal.length > 0) {
      lines.push("## Kontrak Data & API Terkait");
      for (const tbl of selectedTables) {
        const cols = (tbl.fields || [])
          .slice(0, 8)
          .map((f) => `${f.name}:${f.type}${f.constraints ? `(${f.constraints})` : ""}`)
          .join(", ");
        lines.push(`- **Tabel \`${tbl.entity}\`**: ${cols || tbl.description}`);
      }
      for (const ls of selectedLocal) {
        lines.push(`- **LocalStorage \`${ls.key}\`**: ${ls.description} \`${ls.sample_json.slice(0, 140)}\``);
      }
      for (const api of selectedApis) {
        lines.push(`- **\`${api.method} ${api.path}\`** [${api.auth}]: ${api.summary}`);
      }
      lines.push("");
    }

    const sop = prd.blueprint_sop;
    if (sop) {
      const sopBlocks: string[] = [];
      if (sop.pro_builder_sop_md?.trim()) {
        sopBlocks.push(`### Hukum SOP Pro-Builder\n${clipSopExcerpt(sop.pro_builder_sop_md, 480)}`);
      }
      if ((task.layer === "data" || task.layer === "api" || task.layer === "integration") && sop.database_locks_md?.trim()) {
        sopBlocks.push(`### Gembok Data & Integritas\n${clipSopExcerpt(sop.database_locks_md, 480)}`);
      }
      if ((task.layer === "ui" || task.layer === "polish" || task.layer === "integration") && sop.ui_states_contract_md?.trim()) {
        sopBlocks.push(`### Kontrak 5 Kondisi UI\n${clipSopExcerpt(sop.ui_states_contract_md, 480)}`);
      }
      if (sopBlocks.length > 0) {
        lines.push("## Konteks Blueprint & SOP (.planforge/SOP.md)");
        lines.push(sopBlocks.join("\n\n"));
        lines.push("");
      }
    }
  }

  if (task.depends_on.length > 0) {
    lines.push(`## Dependensi`);
    lines.push(`Pastikan task berikut sudah beres: ${task.depends_on.join(", ")}`);
    lines.push("");
  }

  if (task.acceptance_criteria.length > 0) {
    lines.push("## Kriteria Selesai (Acceptance Criteria)");
    for (const ac of task.acceptance_criteria) {
      lines.push(`- [ ] ${ac}`);
    }
    lines.push("");
  }

  if (task.verification) {
    lines.push("## Verifikasi Wajib Sebelum Selesai");
    lines.push("```bash");
    lines.push(task.verification);
    lines.push("```");
  }

  if (task.agent_hint) {
    lines.push("");
    lines.push(`Catatan jebakan & edge case: ${task.agent_hint}`);
  }

  lines.push("");
  lines.push(
    "Prinsip Eksekusi PlanForge: Kontrak publik (data/API/storage_mode), Acceptance Criteria, .planforge/SOP.md, .planforge/DESIGN.md, dan Verifikasi di atas WAJIB terpenuhi 100%. Untuk cara implementasi internal atau kualitas UI/UX, kamu bebas memilih pendekatan Y yang lebih bersih, aman, atau lebih unggul daripada saran awal X selama tidak menambah fitur di luar scope dan seluruh verifikasi tetap hijau."
  );

  return lines.join("\n").trim();
}

export function exportPrdToMarkdown(prd: PrdDoc): string {
  const lines: string[] = [];
  lines.push(`# PRD — ${prd.project_name}`);
  if (prd.one_liner) lines.push(`> ${prd.one_liner}`);
  lines.push("");
  lines.push(`- **Versi:** ${prd.version}`);
  lines.push(`- **Mode Storage:** \`${prd.storage_mode}\``);
  if (prd.starter_note && prd.starter_note !== "tidak ada") {
    lines.push(`- **Starter Stack:** ${prd.starter_note}`);
  }
  lines.push("");

  if (prd.summary) {
    lines.push("## 1. Ringkasan Produk");
    lines.push(prd.summary);
    lines.push("");
  }
  if (prd.first_win) {
    lines.push(`**First Win:** ${prd.first_win}`);
    lines.push("");
  }

  if (prd.features.length > 0) {
    lines.push("## 2. Fitur Inti");
    for (const f of prd.features) {
      lines.push(`### ${f.id ? `${f.id} — ` : ""}${f.name} (${f.phase})`);
      if (f.summary) lines.push(f.summary);
      if (f.goal) lines.push(`- **Tujuan:** ${f.goal}`);
      for (const dw of f.done_when || []) lines.push(`- [ ] ${dw}`);
      lines.push("");
    }
  }

  if (prd.requirements.length > 0) {
    lines.push("## 3. Requirements");
    for (const r of prd.requirements) {
      lines.push(`- **${r.id} [${r.scope.toUpperCase()} / ${r.priority}] ${r.title}**: ${r.description}`);
    }
    lines.push("");
  }

  const seq = buildSequenceMermaid(prd);
  if (seq) {
    lines.push("## 4. Diagram Sequence Alur Pengguna");
    lines.push("```mermaid");
    lines.push(seq);
    lines.push("```");
    lines.push("");
  }

  if (prd.tech_stack.length > 0) {
    lines.push("## 5. Tech Stack");
    lines.push("| Layer | Keputusan | Alasan |");
    lines.push("| :--- | :--- | :--- |");
    for (const ts of prd.tech_stack) {
      lines.push(`| ${ts.layer} | ${ts.decision} | ${ts.rationale} |`);
    }
    lines.push("");
  }

  const erd = buildErdMermaid(prd);
  if (erd) {
    lines.push("## 6. Diagram ERD & Skema Data");
    lines.push("```mermaid");
    lines.push(erd);
    lines.push("```");
    lines.push("");
  }

  if (prd.local_storage_schema.length > 0) {
    lines.push("### Local Storage Schema");
    for (const ls of prd.local_storage_schema) {
      lines.push(`- **\`${ls.key}\`**: ${ls.description}`);
      lines.push("```json");
      lines.push(ls.sample_json);
      lines.push("```");
    }
    lines.push("");
  }

  if (prd.api_contracts.length > 0) {
    lines.push("## 7. Kontrak API");
    lines.push("| Method | Path | Auth | Ringkasan |");
    lines.push("| :--- | :--- | :--- | :--- |");
    for (const api of prd.api_contracts) {
      lines.push(`| \`${api.method}\` | \`${api.path}\` | ${api.auth} | ${api.summary} |`);
    }
    lines.push("");
  }

  if (prd.folder_tree.length > 0) {
    lines.push("## 8. Struktur Folder");
    lines.push("```text");
    lines.push(formatFolderTreeText(buildFolderTreeNodes(prd.folder_tree)));
    lines.push("```");
    lines.push("");
  }

  if (prd.blueprint_sop) {
    const sop = prd.blueprint_sop;
    const rawSopSections: Array<[string, string | undefined]> = [
      ["Rasionalisasi Tech Stack", sop.stack_rationale_md],
      ["Gembok Database & Integritas Data", sop.database_locks_md],
      ["Aturan Siklus Status (State Machine)", sop.state_machine_md],
      ["Kontrak 5 Kondisi Layar (UI/UX States)", sop.ui_states_contract_md],
      ["5 Hukum Wajib Pro-Builder SOP", sop.pro_builder_sop_md],
      ["Matriks Konflik & Skenario Batas", sop.conflict_matrix_md],
      ["Rencana Rollback & Pemulihan Aman", sop.rollback_plan_md]
    ];
    const sopSections = rawSopSections.filter(
      (entry): entry is [string, string] => Boolean(entry[1] && entry[1].trim())
    );

    if (sopSections.length > 0) {
      lines.push("## 9. Blueprint Arsitektur & Pro-Builder SOP");
      for (const [heading, content] of sopSections) {
        lines.push(`### ${heading}`);
        lines.push(content.trim());
        lines.push("");
      }
    }
  }

  return lines.join("\n").trim();
}

export function slugifyProjectName(rawName: string): string {
  return (
    String(rawName || "planforge-app")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64) || "planforge-app"
  );
}

/**
 * Exports all available planning stages (Brief, PRD, Blueprint & SOP, Roadmap, Tasks)
 * into a single clean, portable Markdown file that can be downloaded at any stage
 * without requiring MCP setup or finishing all 5 stages first.
 */
export function exportFullPlanMarkdown(
  bundle: PlanBundle,
  meta?: { title?: string; idea?: string; domainPack?: string; starterId?: string }
): string {
  const projectName =
    bundle.prd?.project_name ||
    bundle.brief?.project_name ||
    (meta?.title && meta.title !== "Sesi baru" ? meta.title : "") ||
    "Proyek PlanForge";

  const lines: string[] = [
    `# ${projectName} — Paket Planning PlanForge`,
    "",
    `- **Domain:** \`${meta?.domainPack || bundle.brief?.domain_pack || "auto"}\``,
    ...(meta?.starterId ? [`- **Starter:** \`${meta.starterId}\``] : []),
    ...(bundle.prd?.storage_mode ? [`- **Storage Mode:** \`${bundle.prd.storage_mode}\``] : []),
    ...(meta?.idea?.trim() ? ["", `> **Ide Awal:** ${meta.idea.trim()}`] : []),
    ""
  ];

  if (bundle.brief) {
    const b = bundle.brief;
    lines.push("---", "", "## Bagian 1 — Brief & Discovery", "");
    if (b.one_liner) lines.push(`**Ringkasan 1 Kalimat:** ${b.one_liner}`, "");
    if (b.brief) lines.push(b.brief, "");
    if (b.audience) lines.push(`- **Target Pengguna:** ${b.audience}`);
    if (b.first_win) lines.push(`- **First Win:** ${b.first_win}`);
    if (b.axes_profile) {
      lines.push(
        `- **Skala & 5 Poros:** \`${b.axes_profile.scale_tier}\` · Runtime: ${b.axes_profile.runtime_target || "-"} · Persistensi: ${b.axes_profile.state_persistence || "-"} · Risiko Konkurensi: ${b.axes_profile.concurrency_risk || "-"}`
      );
    }
    if (b.primary_workflows.length > 0) {
      lines.push("", "### Alur Utama");
      for (const wf of b.primary_workflows) lines.push(`- ${wf}`);
    }
    if (b.cut_from_mvp.length > 0) {
      lines.push("", "### Dipotong dari MVP (Non-Scope Awal)");
      for (const cut of b.cut_from_mvp) lines.push(`- ${cut}`);
    }
    if (b.user_answers.length > 0) {
      lines.push("", "### Jawaban Discovery Pengguna");
      const allQs = [...(b.questions || []), ...(b.ai_questions || [])];
      for (const ua of b.user_answers) {
        const qText =
          ua.question || allQs.find((q) => q.id === ua.question_id)?.question || ua.question_id;
        lines.push(`- **${qText}:** ${ua.answer}`);
      }
    }
    lines.push("");
  }

  if (bundle.prd) {
    lines.push("---", "", exportPrdToMarkdown(bundle.prd), "");
  }

  if (bundle.roadmap && bundle.roadmap.milestones.length > 0) {
    lines.push("---", "", "## Roadmap & Milestone", "");
    const sorted = [...bundle.roadmap.milestones].sort((a, b) => a.order - b.order);
    for (const m of sorted) {
      lines.push(`### ${m.id} — ${m.title} (Effort: ${m.effort})`);
      if (m.outcome) lines.push(m.outcome);
      if (m.feature_refs.length > 0) lines.push(`- **Fitur:** ${m.feature_refs.join(", ")}`);
      if (m.requirement_refs.length > 0) {
        lines.push(`- **Requirements:** ${m.requirement_refs.join(", ")}`);
      }
      for (const ec of m.exit_criteria) lines.push(`- [ ] ${ec}`);
      lines.push("");
    }
    if (bundle.roadmap.sequencing_notes.length > 0) {
      lines.push("### Catatan Urutan");
      for (const note of bundle.roadmap.sequencing_notes) lines.push(`- ${note}`);
      lines.push("");
    }
  }

  if (bundle.tasks && bundle.tasks.tasks.length > 0) {
    lines.push("---", "", `## Daftar Task Eksekusi (${bundle.tasks.tasks.length} Task)`, "");
    for (const t of bundle.tasks.tasks) {
      const box = t.status === "selesai" ? "x" : " ";
      lines.push(`### [${box}] ${t.id} — ${t.title}`);
      lines.push(
        `- **Milestone:** \`${t.milestone_ref}\` · **Fitur:** ${t.feature} · **Layer:** \`${t.layer}\` · **Prioritas:** ${t.priority} · **Ukuran:** ${t.size}`
      );
      if (t.depends_on.length > 0) lines.push(`- **Depends on:** ${t.depends_on.join(", ")}`);
      if (t.files_or_areas.length > 0) {
        lines.push(`- **Area File:** ${t.files_or_areas.map((f) => `\`${f}\``).join(", ")}`);
      }
      if (t.description) lines.push("", t.description);
      if (t.acceptance_criteria.length > 0) {
        lines.push("", "**Acceptance Criteria:**");
        for (const ac of t.acceptance_criteria) lines.push(`- [ ] ${ac}`);
      }
      if (t.verification) lines.push("", `**Verifikasi:** \`${t.verification}\``);
      if (t.behavior) lines.push("", "**Browser behavior**", "```json", JSON.stringify(t.behavior, null, 2), "```");
      if (t.agent_prompt) lines.push("", `**Resep Eksekusi Agen:** ${t.agent_prompt}`);
      if (t.agent_hint) lines.push("", `> **Catatan Penting:** ${t.agent_hint}`);
      lines.push("");
    }
  }

  return lines.join("\n").trim() + "\n";
}
