/* Tabs, rail, stage timer, render dispatcher, action bar and guide view. */
import { el, esc } from "./dom.mjs";
import { hasStage, readCfg, state } from "./state.mjs";
import { ensureWorkerSource } from "./runner-config.mjs";
import { renderRunner } from "./runner-view.mjs";
import { copyText, exportBundle } from "./artifacts.mjs";
import { collectPlanIssues, masalahStrukturRencana } from "../core/plan-readiness.mjs";
import { STAGES } from "../core/plan-schema.mjs";
import { buildAgentPrompt, renderMarkdown, tasksToMd } from "../core/render.mjs";
import { saranLingkungan, starterAktif } from "../core/starter.mjs";

export function refreshRail(){
  for(const s of ["clarify","prd","roadmap","tasks"]) setStage(s, hasStage(s) ? "done" : "", hasStage(s) ? "tersimpan" : "");
  const adaPrd = hasStage("prd");
  setStage("audit", adaPrd ? (state.issues.length ? "err" : "done") : "", adaPrd ? (state.issues.length ? state.issues.length + " celah" : "bersih") : "");
}

export function tabs(){
  const names = [
    ["clarify","Brief",false,"clarify"],
    ["prd","PRD",false,"prd"],
    ["roadmap","Roadmap",false,"roadmap"],
    ["tasks","Tasks",false,"tasks"],
    ["issues","Health",false,"audit"],
    ["runner","Runner",true,""],
    ["panduan","Panduan",true,""],
    ["raw","JSON mentah",true,""]
  ];
  el("tabs").innerHTML = names.map((n,i)=>'<button type="button" role="tab" aria-selected="' + (i===0?"true":"false") + '" class="tab' + (i===0?" on":"") + (n[2]?" tab-aux":"") + '" data-view="' + n[0] + '">' + (n[3] ? '<i class="tab-dot" data-tab-stage="' + n[3] + '" aria-hidden="true"></i>' : "") + '<span>' + n[1] + '</span></button>').join("");
  el("tabs").querySelectorAll(".tab").forEach(b=>b.onclick = ()=>{
    el("tabs").querySelectorAll(".tab").forEach(x=>{ x.classList.remove("on"); x.setAttribute("aria-selected","false"); });
    b.classList.add("on");
    b.setAttribute("aria-selected","true");
    if(b.dataset.view === "runner" && !state._runnerFocus) state._runnerFocus = "all";
    if(state._ui) state._ui.enterDashboard(true);
    draw(b.dataset.view);
  });
}

export function rail(){
  el("rail").innerHTML = STAGES.map(s=>'<div class="stage" data-k="' + s.key + '" data-clickable="1"><i class="dot" aria-hidden="true"></i><div class="stage-text"><b>' + esc(String(s.label || "").replace(/^\d+\.\s*/, "")) + '</b><span></span></div></div>').join("");
  el("rail").querySelectorAll(".stage").forEach(node=>{
    node.addEventListener("click", ()=>{
      const map = {clarify:"clarify", prd:"prd", roadmap:"roadmap", tasks:"tasks", audit:"issues"};
      showView(map[node.dataset.k] || "clarify");
    });
  });
}

export function setStage(k, cls, note){
  const n = el("rail").querySelector('[data-k="' + k + '"]');
  if(!n) return;
  n.className = "stage" + (cls ? " " + cls : "");
  n.querySelector("span").textContent = note || "";
  const td = el("tabs") && el("tabs").querySelector('.tab-dot[data-tab-stage="' + k + '"]');
  if(td) td.dataset.st = cls || "";
  if(state._ui) state._ui.syncStatus();
}

/* Jam per tahap: "mikir… 37 dtk" bikin beda antara model yang sedang bekerja
   dan koneksi yang nggantung. Tidak ada angka = pengguna hanya bisa menebak. */
export let jamTahap = null;

export function mulaiJam(k){
  hentiJam();
  state._streamNote = "";
  const mulai = Date.now();
  const update = ()=>{
    const secs = Math.floor((Date.now()-mulai)/1000);
    const prefix = state._streamNote ? state._streamNote + " · " : "mikir... ";
    setStage(k, "run", prefix + secs + " dtk · batas 240 dtk");
  };
  update();
  jamTahap = { k, id:setInterval(update, 1000) };
}

export function hentiJam(){
  if(jamTahap){ clearInterval(jamTahap.id); jamTahap = null; }
  state._streamNote = "";
}

export function showView(v){
  if(state._ui) state._ui.enterDashboard(true);
  const b = el("tabs").querySelector('[data-view="' + v + '"]');
  if(b){ b.click(); return; }
  draw(v);
}

export function draw(view){
  const d = state.docs;
  const outEl = el("out");
  const sameView = state._lastView === view;
  state._lastView = view;
  const savedScroll = sameView ? {
    outTop: outEl.scrollTop,
    outLeft: outEl.scrollLeft,
    winX: window.scrollX || 0,
    winY: window.scrollY || 0
  } : null;
  let focusSel = null;
  if(sameView && document.activeElement && outEl.contains(document.activeElement)){
    const ae = document.activeElement;
    if(ae.id) focusSel = "#" + ae.id;
    else if(ae.dataset && ae.dataset.g) focusSel = '[data-g="' + ae.dataset.g + '"]';
    else if(ae.dataset && ae.dataset.p) focusSel = '[data-p="' + ae.dataset.p + '"]';
    else if(ae.dataset && ae.dataset.c) focusSel = '[data-c="' + ae.dataset.c + '"]';
    else if(ae.dataset && ae.dataset.tid) focusSel = '.stat[data-tid="' + ae.dataset.tid + '"]';
    else if(ae.dataset && ae.dataset.bh) focusSel = '[data-bh="' + ae.dataset.bh + '"]';
  }
  const finish = ()=>{
    outEl.dataset.runnerFocus = view === "runner" ? (state._runnerFocus || "all") : "all";
    if(state._ui){
      state._ui.syncDashboard();
      if(state._ui.syncView) state._ui.syncView(view);
    }
    if(savedScroll){
      outEl.scrollTop = savedScroll.outTop;
      outEl.scrollLeft = savedScroll.outLeft;
      if(typeof window.scrollTo === "function") window.scrollTo(savedScroll.winX, savedScroll.winY);
      if(focusSel){
        try{
          const nextFocus = outEl.querySelector(focusSel);
          if(nextFocus && typeof nextFocus.focus === "function") nextFocus.focus({ preventScroll:true });
        }catch(e){}
      }
    } else {
      outEl.scrollTop = 0;
    }
  };
  const tabMatch = el("tabs") && el("tabs").querySelector('[data-view="' + view + '"]');
  if(tabMatch){
    el("tabs").querySelectorAll(".tab").forEach(x=>{ x.classList.toggle("on", x === tabMatch); x.setAttribute("aria-selected", String(x === tabMatch)); });
  }
  if(state._ui && (view === "runner" || view === "panduan" || (view !== "issues" && view !== "raw" && d[view]))){
    state._ui.enterDashboard(true);
  }
  if(view === "issues") {
    const adaRencana = !!(d.prd || d.roadmap || d.tasks);
    const starter = starterAktif(readCfg());
    const struktur = adaRencana ? masalahStrukturRencana(d, starter) : [];
    const issues = adaRencana ? collectPlanIssues(d, starter)
      .filter(issue=>typeof issue !== "string" || !struktur.includes(issue)) : state.issues;
    outEl.innerHTML = renderMarkdown("issues", issues, {empty:!adaRencana, fixes:state.autoFixes, auditNote:state.auditNote,
      struktur, warn:saranLingkungan(starter)});
    finish();
    return;
  }
  if(view === "runner"){
    outEl.innerHTML = renderRunner();
    finish();
    if(!state.workerChecked){ state.workerChecked = true; ensureWorkerSource().then((s)=>{ if(s) draw("runner"); }); }
    return;
  }
  if(view === "panduan"){
    outEl.innerHTML = renderPanduan();
    finish();
    return;
  }
  if(view === "raw"){
    outEl.innerHTML = renderMarkdown("raw", {brief:d.clarify, prd:d.prd, roadmap:d.roadmap, tasks:d.tasks, issues:state.issues});
    finish();
    return;
  }
  if(!d[view]){
    const meta = {
      clarify: {
        badge: "Tahap 1 · Brief & Discovery",
        title: "Brief proyek belum disusun",
        desc: "PlanForge akan merangkum asumsi inti, batasan MVP, dan 5 pertanyaan cepat sebelum menyusun PRD."
      },
      prd: {
        badge: "Tahap 2 · Spesifikasi Produk",
        title: "PRD belum dibuat",
        desc: "Dokumen kebutuhan terukur, fitur inti, user flow, skema database, diagram ER, dan pilihan tech stack akan muncul di sini."
      },
      roadmap: {
        badge: "Tahap 3 · Urutan Milestone",
        title: "Roadmap belum dibuat",
        desc: "Rencana bertahap (M-001 dst) lengkap dengan kriteria selesai dan pemetaan fitur MVP akan tampil di sini."
      },
      tasks: {
        badge: "Tahap 4 · Daftar Eksekusi Agen",
        title: "Daftar task belum dibuat",
        desc: "Pecahan task konkret (T-001 dst) dengan file target, dependensi, dan perintah verifikasi akan muncul di sini."
      }
    }[view] || {
      badge: "Plan Studio",
      title: "Belum ada dokumen untuk tahap ini",
      desc: "Mulai generate dari ide proyekmu untuk mengisi tahap ini secara otomatis."
    };
    const hasIdea = !!(readCfg().idea || "").trim();
    const icSpark = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/></svg>';
    const icPlay = '<svg class="ic" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="6 3 20 12 6 21 6 3"/></svg>';
    const icKey = '<svg class="ic" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z"/><circle cx="16.5" cy="7.5" r=".5" fill="currentColor"/></svg>';
    outEl.innerHTML = "<div class='empty-stage-card'>"
      + "<div class='empty-stage-icon'>" + icSpark + "</div>"
      + "<span class='empty-stage-badge'>" + esc(meta.badge) + "</span>"
      + "<h2>" + esc(meta.title) + "</h2>"
      + "<p>" + esc(meta.desc) + "</p>"
      + "<div class='empty-stage-actions'>"
      + (hasIdea
          ? "<button type='button' class='go' data-act='retryStage' data-stage='" + esc(view) + "'>" + icPlay + "<span>Mulai bangun rencana</span></button>"
          : "<button type='button' class='go' data-act='goLanding'>" + icPlay + "<span>Tulis ide proyek dulu</span></button>")
      + "<button type='button' data-act='pickStageModel' data-stage='" + esc(view) + "'>" + icKey + "<span>Atur model tahap ini</span></button>"
      + "</div></div>";
    finish();
    return;
  }
  outEl.innerHTML = renderMarkdown(view, d[view], d);
  finish();
}

export function drawActions(){
  const host = el("canvasActions");
  if(!host || document.getElementById("btnExport")) return;
  const mk = (svg, label, id)=>{
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn btn-ghost btn-xs";
    b.id = id;
    b.innerHTML = svg + "<span>" + label + "</span>";
    return b;
  };
  const icDl = '<svg class="ic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>';
  const icCopy = '<svg class="ic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>';
  const icTerm = '<svg class="ic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 17 10 11 4 5"/><line x1="12" x2="20" y1="19" y2="19"/></svg>';
  const exp = mk(icDl, "Ekspor ZIP", "btnExport");
  exp.onclick = exportBundle;
  const cp = mk(icCopy, "Salin TASKS.md", "btnCopy");
  cp.onclick = ()=>copyText(tasksToMd(state.docs.tasks||{tasks:[]}), cp);
  const ap = mk(icTerm, "Prompt agen", "btnAgent");
  ap.onclick = ()=>copyText(buildAgentPrompt(readCfg(), state.docs), ap);
  host.appendChild(exp); host.appendChild(cp); host.appendChild(ap);
}

/* Panduan orang baru: point-and-click, tanpa istilah teknis yang tidak dijelaskan. */
export function renderPanduan(){
  const h = [];
  h.push("<h1>Panduan pakai PlanForge (dari nol)</h1>");
  h.push("<p class='hint'>Dua kunci yang berbeda: <b>kunci planning</b> (API key di modal BYOK PlanForge untuk menyusun 4 dokumen rencana) "
    + "dan <b>model di aplikasi coding</b> (diatur di aplikasi IDE itu sendiri). Keduanya tidak saling menggantikan.</p>");
  h.push("<h2>Coba gratis dulu (tanpa API key)</h2>");
  h.push("<pre>" + esc("1. Di layar awal, klik 'Coba mode demo' atau buka BYOK lalu pilih 'Demo offline (tanpa key, hasil contoh)'.\n"
    + "2. Isi kotak ide proyek dengan satu kalimat singkat.\n"
    + "3. Klik 'Generate'. Tunggu sampai 5 tahap selesai di Dashboard.\n"
    + "4. Buka tab Brief, PRD, Roadmap, dan Tasks untuk memeriksa hasilnya.") + "</pre>");
  h.push("<h2>Pakai ide sendiri (BYOK)</h2>");
  h.push("<pre>" + esc("1. Klik tombol BYOK di kanan kotak prompt (atau di header Dashboard).\n"
    + "2. Pilih provider 'OpenRouter (BYOK)', tempel API key kamu, lalu klik 'Test Key & Muat Model'.\n"
    + "3. Gunakan kotak pencarian model atau preset 'Hemat' untuk memasang model pada 5 tahap.\n"
    + "4. Klik 'Cek sisa kredit' bila ingin mengecek saldo tanpa memanggil AI.\n"
    + "5. Tutup modal, tulis ide kamu, lalu klik 'Generate'.") + "</pre>");
  h.push("<h2>Connect ke aplikasi coding</h2>");
  h.push("<pre>" + esc("1. Buka panel 'Connections' di sisi kanan atau tab 'Runner'. Pastikan 'Kualitas rencana: Siap dieksekusi'.\n"
    + "2. Pilih aplikasi IDE, klik 'Connect ke folder proyek', pilih folder target.\n"
    + "3. Tulis path lengkap folder sekali, mis. D:/PROJECTS/proyekku.\n"
    + "4. Klik 'Lanjut', cek daftar file yang akan ditulis, lalu 'Ya, tulis sekarang'.\n"
    + "5. Salin trigger prompt, buka aplikasi coding di folder itu, tempel sekali, lalu pantau progresnya.") + "</pre>");
  h.push("<p class='hint'>Jika rencana berubah sesudah Connect, jangan ulang Connect dari awal: klik "
    + "<b>Sinkron ke folder (1 klik)</b> di panel Connections atau tab Runner, lalu minta agen memanggil <code>audit_plan</code> lagi.</p>");
  h.push("<h2>Jika terjadi kendala</h2>");
  h.push("<pre>" + esc("401 = key salah atau kedaluwarsa -> buka BYOK dan tempel ulang.\n"
    + "402 = kredit habis atau batas key tercapai -> cek menu Credits dan Keys di OpenRouter.\n"
    + "403 = batas budget atau izin model menolak -> cek pengaturan akun provider.\n"
    + "429 = terlalu cepat / rate limit -> tunggu sebentar, terutama pada model :free.\n"
    + "Lama tanpa pesan error = model masih bekerja (lihat timer di rail tahap), bukan kredit habis.\n"
    + "Tahap yang sudah selesai otomatis tersimpan, jadi tombol 'Jalankan' cukup melanjutkan tahap yang tersisa.") + "</pre>");
  h.push("<h2>Registrasi global sekali (WorkBuddy / Antigravity / Cline / Qoder)</h2>");
  h.push("<p>Aplikasi ini <b>tidak membaca file config dari folder proyek</b>. Itu aturan aplikasi masing-masing. "
    + "Panel Connect menyediakan path global persis, blok siap salin, dan langkah bernomor. "
    + "Tempel blok tersebut ke dalam <code>mcpServers</code> (jangan hapus server lain), simpan, lalu tutup dan buka lagi aplikasinya.</p>");
  h.push("<p class='hint'>VS Code, Cursor, dan Claude Code membaca file config langsung dari folder proyek. "
    + "Connect sudah menyiapkan format konfigurasi yang sesuai untuk masing-masing aplikasi.</p>");
  return h.join("\n");
}
