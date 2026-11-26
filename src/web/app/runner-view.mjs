/* Modular Runner / Connect / Monitor renderer — supports focused sidebar views and full view. */
import { esc } from "./dom.mjs";
import { readCfg, state } from "./state.mjs";
import { gates, pkgDir, pkgOpts } from "./runner-config.mjs";
import { connectConn, connectPanel, perluSinkron, progresPanel } from "./connect.mjs";
import { githubPanel } from "./artifacts.mjs";
import { AGENT_ADAPTERS, connConfigJson, connNama, connPrompt } from "../core/connect.mjs";
import { gateCounts } from "../core/gate-counts.mjs";
import { normStatus } from "../core/plan-normalize.mjs";
import { collectPlanIssues, rubrikRencana } from "../core/plan-readiness.mjs";
import { AGENT_PRESETS, hitungBudget, planTaskList, sisaMilestone, taskMuat } from "../core/plan-workspace.mjs";
import { runnerCommand } from "../core/runner.mjs";
import { agentsMd } from "../core/runner-package.mjs";
import { starterAktif } from "../core/starter.mjs";

export function renderRunner(){
  const g = gates(), c = gateCounts(g), d = state.docs, ts = planTaskList(d);
  const doneCount = ts.filter(t=>(normStatus(t.status) || "belum mulai") === "selesai").length;
  const ready = !ts.length ? 0 : ts.length - doneCount;
  const pk = Object.assign({ agent: connectConn(), starter: readCfg().starter }, pkgOpts());
  const wk = pk.workerPath || "worker.mjs";
  const ck = connectConn(), ad = AGENT_ADAPTERS[ck] || AGENT_ADAPTERS.agy;
  const cmd = runnerCommand(g, pk);
  const cliTab = state._runnerCliTab || "watchlist";
  const icCopy = '<svg class="ic" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>';
  const icDl = '<svg class="ic" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>';
  const icTerm = '<svg class="ic" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 17 10 11 4 5"/><line x1="12" x2="20" y1="19" y2="19"/></svg>';
  const icReset = '<svg class="ic" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>';
  const starter = starterAktif(readCfg());
  const rubrik = rubrikRencana(d, collectPlanIssues(d, starter), starter);
  const mcpFile = ad.file || ".planforge/mcp-universal.json";
  const h = [];

  /* ==================== SECTION A: CONNECT HUB ==================== */
  h.push("<div class='r-sec' data-rsec='connect'>");
  if(state.runnerNote) h.push("<p class='" + (/DITAHAN|ditahan|gagal|Berhenti/i.test(state.runnerNote) ? "warn" : "ok") + "'>" + esc(state.runnerNote) + "</p>");

  h.push("<div class='runner-summary-banner'><p style='margin:0' class='" + (rubrik.siap ? "ok" : "warn") + "'><b>Kualitas rencana: " + esc(rubrik.label) + " (skor " + rubrik.skor + ")</b>"
    + (rubrik.siap ? ". Aman dikirim ke folder proyek." : ": " + esc(rubrik.error.slice(0,3).join(" · "))
      + (rubrik.error.length > 3 ? " (+" + (rubrik.error.length-3) + " lagi)" : "") + ". Connect ditahan sampai beres.") + "</p>");
  h.push("<div class='bar' style='margin:0'>"
    + "<button type='button' class='sm' data-act='gBetulkanAlias'>Betulkan alat ukur yang jelas</button>"
    + (!rubrik.siap ? "<button type='button' class='sm go' data-act='tambal'>Minta AI tambal (" + rubrik.error.length + " celah)</button>" : "")
    + (perluSinkron() ? "<button type='button' class='sm go' data-act='cSinkron'>Sinkron ke folder (1 klik)</button>" : "")
    + "</div></div>");

  if(rubrik.warn.length) h.push("<details class='environment-hints'><summary>Persiapan lingkungan - tidak menahan Connect (" + rubrik.warn.length + " catatan)</summary><ul>"
    + rubrik.warn.map(s=>"<li>" + esc(s) + "</li>").join("") + "</ul></details>");
  if(perluSinkron()) h.push("<p class='warn'>Rencana berubah sejak Connect terakhir"
    + (state.lastConnect ? " ke <code>" + esc(state.lastConnect.path) + "</code>" : "")
    + ". Klik <b>Sinkron ke folder</b> tanpa perlu pilih folder ulang atau daftar ulang connector.</p>");
  if(!ts.length) h.push("<p class='warn'>Belum ada task. Jalankan pipeline terlebih dahulu. Paket worker tetap bisa diunduh, tapi isinya kosong.</p>");

  h.push("<div id='pf-connect'>" + connectPanel() + "</div>");

  h.push("<div class='export-handoff-card'>"
    + "<h2>Ekspor &amp; Handoff Manual</h2>"
    + "<p class='hint' style='margin-bottom:0'>Opsi unduh atau salin dokumen rencana secara manual (PRD, Roadmap, TASKS.md, dan prompt agen) tanpa akses tulis folder.</p>"
    + "<div class='export-handoff-grid'>"
    + "<button type='button' class='sm' data-act='exportZip'>" + icDl + "<span>Ekspor ZIP</span></button>"
    + "<button type='button' class='sm' data-act='copyTasksMd'>" + icCopy + "<span>Salin TASKS.md</span></button>"
    + "<button type='button' class='sm' data-act='copyAgentPrompt'>" + icTerm + "<span>Salin Prompt Agen</span></button>"
    + "<button type='button' class='sm go' data-act='gPkg'>" + icDl + "<span>Unduh Paket " + (state.workerSource ? "+ worker.mjs" : "worker") + "</span></button>"
    + "</div></div>");

  h.push(githubPanel());

  let mcpHint;
  if(ad.globalPath){
    mcpHint = "Supaya " + esc(ad.label) + " bisa baca-tulis state lewat tool (jalur B), gabungkan entri <code>mcpServers." + esc(connNama(pk)) + "</code> ke <code>" + esc(ad.globalPath) + "</code> (global) tanpa menghapus server lain, termasuk legacy <code>planforge</code>."
      + " " + esc(ad.label) + " TIDAK membaca <code>" + esc(mcpFile) + "</code> di folder proyek — file itu cuma tempat menyalin bloknya; restart aplikasi tidak membuat file proyek terbaca.";
  } else if(ad.file && ad.file !== ".planforge/mcp-universal.json"){
    mcpHint = "Supaya " + esc(ad.label) + " bisa baca-tulis state lewat tool (jalur B), blok <code>mcpServers." + esc(connNama(pk)) + "</code> ditulis ke <code>" + esc(mcpFile) + "</code> di folder proyek tanpa menghapus server lain, termasuk legacy <code>planforge</code>."
      + " " + esc(ad.label) + " membaca file itu dari folder proyek; restart aplikasi sesudah menambah server.";
  } else {
    mcpHint = "Supaya " + esc(ad.label) + " bisa baca-tulis state lewat tool (jalur B), salin blok <code>mcpServers." + esc(connNama(pk)) + "</code> dari <code>" + esc(mcpFile) + "</code> ke pengaturan MCP aplikasinya tanpa menghapus server lain, termasuk legacy <code>planforge</code>."
      + " " + esc(ad.label) + " tidak punya file konfigurasi proyek, jadi blok itu hanya tempat menyalin; restart saja tidak mendaftarkan connector.";
  }
  mcpHint += " Tool yang muncul: next_task, get_task, mark_done, mark_failed, mark_blocked, plan_status, gate_list, audit_plan.";
  if(ck === "agy") mcpHint += " Izin default MCP di Antigravity adalah <i>Ask</i> (minta konfirmasi per pemakaian tool) — ubah ke auto-approve hanya kalau kamu memang mau lepas tangan.";

  h.push("<details><summary>Paket manual, blok MCP &amp; isi " + esc(ad.rules) + "</summary>"
    + "<div style='margin-top:10px'>"
    + "<div class='row'><div><label>Folder proyek di disk (absolut, opsional)</label>"
    + "<input type='text' data-p='dir' value='" + esc(pkgDir()) + "' placeholder='C:/Users/kamu/proyek — kosongkan kalau jalan dari terminal di dalam folder itu'></div>"
    + "<div style='flex:0 0 210px'><label>Pilih agen</label><select data-p='conn'>"
    + Object.keys(AGENT_ADAPTERS).map(k=>"<option value='" + k + "'" + (k === ck ? " selected" : "") + ">" + esc(AGENT_ADAPTERS[k].label) + "</option>").join("")
    + "</select></div></div>"
    + "<div class='bar'>"
    + "<button type='button' class='sm go' data-act='gPkg'>" + icDl + "<span>Unduh paket " + (state.workerSource ? "+ worker.mjs" : "worker") + "</span></button>"
    + "<button type='button' class='sm' data-act='gConnCopy'>" + icCopy + "<span>Salin blok MCP</span></button>"
    + "<span class='cost'>" + (state.workerSource ? "worker.mjs terbaca, ikut ke paket" : "worker.mjs belum terbaca, jalankan node worker.mjs embed") + "</span></div>"
    + "<p class='hint'>Kosong = perintah dan konfigurasi MCP memakai path relatif <code>worker.mjs</code>; jalankan dari folder proyek target."
    + " Tanpa <code>--dir</code>, worker mencari rencana dari folder kerja proses terlebih dahulu, baru dari lokasi worker — jadi bisa memilih proyek lain."
    + " Untuk connector global atau worker terpisah, isi folder absolut agar paket menyertakan path worker dan <code>--dir</code> yang jelas"
    + (pk.projectDir ? " <code>" + esc(pk.projectDir) + "</code>" : "") + ". Tetap cocokkan folder lewat <code>plan_status</code> sebelum bekerja.</p>"
    + "<p class='hint'>" + mcpHint + "</p>"
    + "<pre>" + esc([
      "node " + wk + " connect " + ck,
      ad.file ? "  -> nulis " + ad.file + "  (blok MCP)" : "  -> tidak ada file proyek; pakai UI aplikasinya buat tambah MCP server",
      "  -> nulis " + ad.rules + "  (instruksi cara pakai task list)",
      "",
      "lalu di " + ad.label + " tulis: Baca " + ad.rules + ". " + connPrompt(pk)
    ].join("\n")) + "</pre>"
    + "<p class='hint'>File konfigurasi tertulis BELUM membuktikan MCP terbaca atau terhubung. Verifikasi lewat <code>plan_status</code> sebelum bekerja. "
    + esc(ad.hint) + ". API model saja tidak menjalankan file atau terminal di komputermu; aplikasi agen yang menyediakan alat tersebut."
    + " Provider yang sama bisa dipakai untuk coding jika didukung aplikasi agen, tetapi model dan autentikasinya diatur terpisah dari planning PlanForge.</p>"
    + "<details><summary class='hint'>Blok JSON MCP untuk " + esc(ad.label) + "</summary><pre>" + esc(connConfigJson(ck, pk)) + "</pre></details>"
    + "<details><summary class='hint'>Lihat isi lengkap " + esc(ad.rules) + "</summary><pre>" + esc(agentsMd(d, g, pk)) + "</pre></details>"
    + "</div></details>");
  h.push("</div>");

  /* ==================== SECTION B: LIVE EXECUTION MONITOR ==================== */
  const prog = state.progres;
  const monDone = prog ? prog.done : doneCount;
  const monTotal = prog ? prog.total : ts.length;
  const monPct = monTotal ? Math.round(monDone / monTotal * 100) : 0;
  const activeTaskRow = prog && Array.isArray(prog.rows) ? prog.rows.find(r=>r.status === "sedang") : null;
  const connAd = state.lastConnect && AGENT_ADAPTERS[state.lastConnect.conn] ? AGENT_ADAPTERS[state.lastConnect.conn] : ad;
  h.push("<div class='r-sec' data-rsec='monitor'>");
  h.push("<div class='r-kpi-grid'>"
    + "<div class='r-kpi'><div class='r-kpi-label'>Task Selesai</div><div class='r-kpi-val'>" + monDone + " / " + monTotal + "</div><div class='r-kpi-sub'>" + monPct + "% selesai</div></div>"
    + "<div class='r-kpi'><div class='r-kpi-label'>Task Tersisa</div><div class='r-kpi-val'>" + Math.max(0, monTotal - monDone) + "</div><div class='r-kpi-sub'>" + (prog && prog.lastTask ? "Terakhir: " + esc(prog.lastTask) : "Dari daftar rencana") + "</div></div>"
    + "<div class='r-kpi'><div class='r-kpi-label'>Kesiapan Rencana</div><div class='r-kpi-val'>" + rubrik.skor + "</div><div class='r-kpi-sub'>" + esc(rubrik.label) + "</div></div>"
    + "<div class='r-kpi'><div class='r-kpi-label'>Folder Terhubung</div><div class='r-kpi-val' style='font-size:14px;margin-top:8px'>" + (state.lastConnect ? esc(connAd.label) : "Belum") + "</div><div class='r-kpi-sub' title='" + esc(state.lastConnect && state.lastConnect.path || "") + "'>" + (state.lastConnect && state.lastConnect.path ? esc(state.lastConnect.path) : "Hubungkan lewat Connect") + "</div></div>"
    + "</div>");

  if(activeTaskRow){
    h.push("<div class='live-build-card'>"
      + "<div class='live-build-head'>"
      + "<div class='live-build-title'><span class='gen-pulse-orb' aria-hidden='true'></span><span>Sedang dibangun oleh agen</span></div>"
      + "<span class='pill'>" + esc(activeTaskRow.id) + "</span></div>"
      + "<p class='live-build-sub'>" + esc(activeTaskRow.title || "") + "</p>"
      + "<div class='meter-track' style='margin:0'><div class='meter-fill is-live' style='width:" + Math.max(8, monPct) + "%'></div></div>"
      + "</div>");
  } else if(prog && prog.total > 0 && prog.done === prog.total){
    h.push("<div class='live-build-card is-complete'>"
      + "<div class='live-build-head' style='margin-bottom:4px'>"
      + "<div class='live-build-title'><span class='status-dot' data-state='ready' aria-hidden='true'></span><span>Semua task selesai dieksekusi</span></div>"
      + "<span class='pill'>" + prog.done + "/" + prog.total + "</span></div>"
      + "<p class='live-build-sub' style='margin:0'>Progres folder mencapai 100%. Jalankan review akhir atau lanjut buat sesi baru.</p>"
      + "</div>");
  }

  h.push(progresPanel() || (!state.lastConnect
    ? "<div class='card' style='display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:0'>"
      + "<div><strong style='display:block;margin-bottom:3px'>Belum ada folder proyek terhubung</strong>"
      + "<span class='hint' style='margin:0'>Hubungkan folder proyek lewat Connect agar PlanForge bisa membaca progres live dari <code>.planforge/state.json</code>.</span></div>"
      + "<button type='button' class='sm go' data-act='gConnect'>Connect ke folder proyek</button></div>"
    : ""));
  h.push("</div>");

  /* ==================== SECTION C: GATES & PROMPTS (WATCHLIST-FIRST) ==================== */
  h.push("<div class='r-sec' data-rsec='cli'>");
  h.push("<div class='r-cli-tabs' role='tablist' aria-label='Bagian Gates dan Prompts'>"
    + "<button type='button' class='r-cli-tab" + (cliTab === "watchlist" ? " on" : "") + "' data-cli-tab='watchlist'>1. Watchlist Prompts</button>"
    + "<button type='button' class='r-cli-tab" + (cliTab === "gates" ? " on" : "") + "' data-cli-tab='gates'>2. Hard Gates</button>"
    + "<button type='button' class='r-cli-tab" + (cliTab === "budget" ? " on" : "") + "' data-cli-tab='budget'>3. Ritme &amp; Rem</button>"
    + "<button type='button' class='r-cli-tab" + (cliTab === "agent" ? " on" : "") + "' data-cli-tab='agent'>4. CLI Runner</button>"
    + "</div>");

  // Pane 1: Watchlist Prompts (Default Active)
  h.push("<div class='r-cli-pane" + (cliTab === "watchlist" ? " on" : "") + "' data-cli-pane='watchlist'>");
  h.push("<h2>1. Watchlist Prompts — audit &amp; kualitas pasca-task</h2>");
  h.push("<p class='hint'>Tier <b>ringan</b> jalan tiap task; tier <b>penuh</b> (audit &rarr; fix &rarr; refactor &rarr; perf) jalan tiap " + g.limits.fullEvery + " task / akhir milestone. Token <code>{FROM}</code> dan <code>{TO}</code> diisi rentang task selesai.</p>");
  (g.reviews || []).forEach((x,i)=>{
    h.push("<div class='srow" + (x.enabled ? " on" : "") + "' style='align-items:flex-start'>"
      + "<input type='checkbox' data-g='reviews." + i + ".enabled'" + (x.enabled ? " checked" : "") + " style='margin-top:6px'>"
      + "<div style='flex:1'>"
      + "<div class='row'><div><label>Nama prompt / gerbang</label><input type='text' data-g='reviews." + i + ".label' value='" + esc(x.label) + "'></div>"
      + "<div style='flex:0 0 150px'><label>Tier</label><select data-g='reviews." + i + ".tier'>"
      + ["light","full"].map(t=>"<option value='" + t + "'" + (x.tier === t ? " selected" : "") + ">" + (t === "light" ? "ringan / tiap task" : "penuh / berkala") + "</option>").join("")
      + "</select></div>"
      + "<div style='flex:0 0 auto'><label>&nbsp;</label><button type='button' class='sm' data-act='gDelFull' data-i='" + i + "'>hapus</button></div></div>"
      + "<label>Prompt instruksi agen</label><textarea data-g='reviews." + i + ".prompt' style='min-height:74px'>" + esc(x.prompt) + "</textarea>"
      + "</div></div>");
  });
  h.push("<button type='button' class='sm' data-act='gAddFull'>+ Tambah Prompt Kustom</button>");
  h.push("</div>");

  // Pane 2: Hard Gates
  h.push("<div class='r-cli-pane" + (cliTab === "gates" ? " on" : "") + "' data-cli-pane='gates'>");
  h.push("<h2>2. Hard Gates — perintah verifikasi sungguhan tiap task</h2>");
  h.push("<p class='hint'>Perintah sungguhan yang dieksekusi worker. Centang \"menahan\" = task dianggap gagal dan agen menerima instruksi perbaikan sebelum lanjut.</p>");
  (g.hard || []).forEach((x,i)=>{
    h.push("<div class='srow" + (x.enabled ? " on" : "") + "' style='align-items:flex-start'>"
      + "<input type='checkbox' data-g='hard." + i + ".enabled'" + (x.enabled ? " checked" : "") + " style='margin-top:6px'>"
      + "<div style='flex:1'>"
      + "<div class='row'><div style='flex:0 0 28%'><label>Nama</label><input type='text' data-g='hard." + i + ".label' value='" + esc(x.label) + "'></div>"
      + "<div><label>Perintah</label><input type='text' data-g='hard." + i + ".cmd' value='" + esc(x.cmd) + "'></div>"
      + "<div style='flex:0 0 92px'><label>Menahan</label><label class='check' style='margin-top:6px'><input type='checkbox' id='hb" + i + "' data-g='hard." + i + ".blocking'" + (x.blocking !== false ? " checked" : "") + "><span>biar gagal</span></label></div>"
      + "<div style='flex:0 0 auto'><label>&nbsp;</label><button type='button' class='sm' data-act='gDelHard' data-i='" + i + "'>hapus</button></div></div>"
      + (x.metrics ? "<div class='hint'>target: FCP &le; " + x.metrics.firstContentfulPaint_ms + "ms · TTI &le; " + x.metrics.interactive_ms + "ms · bundle &le; " + x.metrics.totalByteWeight_kb + "kB"
          + "<div class='row' style='margin-top:6px'>"
          + "<div><label>FCP (ms)</label><input type='text' data-g='hard." + i + ".metrics.firstContentfulPaint_ms' value='" + esc(x.metrics.firstContentfulPaint_ms) + "'></div>"
          + "<div><label>TTI (ms)</label><input type='text' data-g='hard." + i + ".metrics.interactive_ms' value='" + esc(x.metrics.interactive_ms) + "'></div>"
          + "<div><label>Bundle (kB)</label><input type='text' data-g='hard." + i + ".metrics.totalByteWeight_kb' value='" + esc(x.metrics.totalByteWeight_kb) + "'></div></div></div>" : "")
      + "</div></div>");
  });
  h.push("<button type='button' class='sm' data-act='gAddHard'>+ Tambah Perintah</button>");
  h.push("</div>");

  // Pane 3: Ritme & Safety Brakes
  h.push("<div class='r-cli-pane" + (cliTab === "budget" ? " on" : "") + "' data-cli-pane='budget'>");
  h.push("<h2>3. Ritme &amp; rem otomatis</h2>");
  h.push("<div class='row'>"
    + "<div><label>Gerbang penuh tiap N task</label><input type='text' data-g='limits.fullEvery' value='" + esc(g.limits.fullEvery) + "'></div>"
    + "<div><label>Budget panggilan agen</label><input type='text' data-g='limits.maxCalls' value='" + esc(g.limits.maxCalls) + "'></div>"
    + "<div><label>Stop setelah N gagal beruntun</label><input type='text' data-g='limits.maxConsecutiveFails' value='" + esc(g.limits.maxConsecutiveFails) + "'></div></div>");
  h.push("<div class='row'>"
    + "<div><label>Plafon biaya (USD, kosong = tanpa batas)</label><input type='text' data-g='limits.maxCostUsd' value='" + esc(g.limits.maxCostUsd) + "' placeholder='0'></div>"
    + "<div><label>Budget panggilan per sesi</label><input type='text' data-g='limits.maxCallsPerRun' value='" + esc(g.limits.maxCallsPerRun) + "' placeholder='40'></div>"
    + "<div><label>Plafon token (kosong = tanpa batas)</label><input type='text' data-g='limits.maxTokens' value='" + esc(g.limits.maxTokens) + "' placeholder='kosong'></div></div>");
  h.push("<p class='hint'>Plafon biaya <b>0</b> menghentikan runner setelah biaya yang dilaporkan agen melebihi $0."
    + " Ini bukan jaminan gratis: panggilan yang sudah terjadi bisa tetap ditagih, dan laporan $0 belum tentu mencerminkan tagihan provider."
    + " Periksa harga serta batas kuota di aplikasi/provider sebelum menjalankan. Yang dihitung total biaya tercatat di <code>state.json</code>, bukan per sesi.</p>");
  h.push("<div class='row'>"
    + "<div><label>Ronde perbaikan per gerbang gagal</label><input type='text' data-g='limits.fixRounds' value='" + esc(g.limits.fixRounds) + "'></div>"
    + "<div><label>&nbsp;</label><div class='check' style='margin-top:0'><input type='checkbox' id='gME' data-g='limits.fullAtMilestoneEnd'" + (g.limits.fullAtMilestoneEnd ? " checked" : "") + "><label for='gME' style='margin:0'>gerbang penuh juga di akhir milestone</label></div></div>"
    + "<div><label>&nbsp;</label><div class='check' style='margin-top:0'><input type='checkbox' id='gAC' data-g='limits.autoCommit'" + (g.limits.autoCommit !== false ? " checked" : "") + "><label for='gAC' style='margin:0'>commit git tiap task selesai</label></div></div></div>");
  const sisaM = sisaMilestone(d.roadmap && d.roadmap.milestones, ts, t=>normStatus(t.status) || "belum mulai");
  const b = hitungBudget(ready, g, sisaM);
  const kurang = [];
  if(g.limits.maxCalls != null && g.limits.maxCalls < b.total)
    kurang.push("<code>maxCalls " + g.limits.maxCalls + "</code> cuma muat sekitar <b>" + taskMuat(g.limits.maxCalls, g, sisaM) + " task</b>");
  if(g.limits.maxCallsPerRun != null && g.limits.maxCallsPerRun < b.total)
    kurang.push("<code>maxCallsPerRun " + g.limits.maxCallsPerRun + "</code> memotong satu sesi di sekitar <b>" + taskMuat(g.limits.maxCallsPerRun, g, sisaM) + " task</b>");
  h.push("<p class='hint'>Menghabiskan <b>" + ready + " task tersisa</b> butuh sekitar <b>" + b.total + "</b> panggilan agen: "
    + b.kerja + " kerja + review ringan, " + b.penuh + " gerbang penuh (" + b.putaran + " putaran x " + c.full.length + " reviewer), " + b.cadangan + " cadangan perbaikan."
    + (kurang.length ? "<br><b>Budget belum cukup:</b> " + kurang.join("; ") + "." : " Budget cukup untuk satu jalan penuh.") + "</p>");
  h.push("<div class='bar'><button type='button' class='sm' data-act='gBudget'>Set budget ke " + b.total + " panggilan</button>"
    + "<span class='cost'>plafon biaya tidak ikut diubah</span></div>");
  h.push("</div>");

  // Pane 4: CLI Runner (Optional Headless Mode)
  h.push("<div class='r-cli-pane" + (cliTab === "agent" ? " on" : "") + "' data-cli-pane='agent'>");
  h.push("<h2>4. CLI Runner (opsional — mode terminal otonom)</h2>");
  h.push("<p class='hint'>Preset ini hanya untuk mode runner CLI otonom (<code>worker.mjs run</code>), bukan pilihan model di chat IDE. Jangan jalankan mode chat &amp; runner CLI bersamaan. <b>Task tersisa " + ready + " dari " + ts.length + ".</b></p>");
  h.push("<div class='row'><div><label>Preset agen</label><select data-g='__agent'>"
    + Object.keys(AGENT_PRESETS).map(k=>"<option value='" + k + "'" + (g.agent.name === k ? " selected" : "") + ">" + esc(AGENT_PRESETS[k].label) + "</option>").join("")
    + "</select></div>"
    + "<div style='flex:0 0 150px'><label>Timeout / panggilan (menit)</label><input type='text' data-g='agent.timeoutMin' value='" + esc(g.agent.timeoutMin || 20) + "'></div></div>");
  h.push("<div class='row'><div><label>Perintah</label><input type='text' data-g='agent.cmd' value='" + esc(g.agent.cmd) + "' placeholder='agy'></div></div>");
  h.push("<label>Argumen (satu per baris; <code>{PROMPT}</code> diganti isi task, <code>{SESSION}</code> untuk melanjutkan sesi)</label>");
  h.push("<textarea data-g='agent.args' style='min-height:74px'>" + esc((g.agent.args || []).join("\n")) + "</textarea>");
  h.push("<label style='margin-top:8px'>Argumen saat melanjutkan sesi yang sama (kosong = panggilan baru tiap prompt)</label>");
  h.push("<textarea data-g='agent.contArgs' style='min-height:60px'>" + esc((g.agent.contArgs || []).join("\n")) + "</textarea>");
  h.push("<p class='hint'>Antigravity CLI: <code>agy -p \"&lt;prompt&gt;\" --output-format json</code>. Runner membaca field <code>result</code> dan <code>session_id</code> dari JSON itu.</p>");
  h.push("</div>");

  // Sticky CLI Action Bar
  h.push("<div class='r-sticky-cmd'>"
    + "<code>" + esc(cmd) + "</code>"
    + "<button type='button' class='sm' data-act='gCmd'>" + icCopy + "<span>Salin perintah jalan</span></button>"
    + "<button type='button' class='sm go' data-act='gPkg'>" + icDl + "<span>Unduh paket " + (state.workerSource ? "+ worker.mjs" : "worker") + "</span></button>"
    + "<button type='button' class='sm' data-act='gReset'>" + icReset + "<span>Pakai bawaan</span></button>"
    + "</div>");
  h.push("</div>");

  return h.join("\n");
}
