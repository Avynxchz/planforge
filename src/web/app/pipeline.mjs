/* Model transport, stage execution, full run, repair and questionnaire. */
import { el, esc, escA } from "./dom.mjs";
import { MAIN_STAGES, PROFILES, hasStage, ideaFp, persist, pushHistory, readCfg, saveDocs, seedFor, staleReasons, state, tidyPlan } from "./state.mjs";
import { draw, drawActions, hentiJam, mulaiJam, setStage, showView } from "./views.mjs";
import { DEMO } from "../core/demo.mjs";
import { normalisasiAliasBehavior } from "../core/behavior-alias.mjs";
import { extractJson } from "../core/plan-normalize.mjs";
import { applyImprovingPatches, mergeTaskChunk, taskChunks, terapkanJawabanClarify } from "../core/plan-ops.mjs";
import { collectPlanIssues } from "../core/plan-readiness.mjs";
import { lintPlanVerifications, sanitizePlanChecks } from "../core/verification-lint.mjs";
import { STAGES } from "../core/plan-schema.mjs";
import { buildStageMessages } from "../core/prompts.mjs";
import { starterAktif } from "../core/starter.mjs";

export async function tambalNow(btn){
  const cfg = readCfg();
  if(!state.docs.prd){ alert("Belum ada PRD untuk diaudit. Jalankan pipeline dulu."); return; }
  if(cfg.provider === "demo"){ alert("Mode demo tidak bisa menambal — hasilnya sudah tetap. Ganti provider ke OpenRouter dan isi API key."); return; }
  if((PROFILES[cfg.provider]||{}).needsKey && !cfg.apiKey){ el("apiKey").focus(); alert("API key belum diisi."); return; }
  if(btn){ btn.disabled = true; btn.textContent = "menambal…"; }
  el("runAll").disabled = true; el("rerunAll").disabled = true; el("stop").disabled = false;
  state.abort = new AbortController();
  setStage("audit", "run", "menambal…");
  pushHistory("sebelum tambal manual");
  try{
    const total = await tambalKonvergen(cfg);
    state.auditNote = "Penambalan " + new Date().toLocaleTimeString("id-ID") + ": " + total.applied + " patch diterapkan dalam "
      + total.rounds + " ronde, celah " + total.beforeProblems + " → " + state.docs.issues.length + "."
      + (total.skipped.length ? " " + total.skipped.slice(0,3).join("; ") + "." : "")
      + (state.docs.issues.length ? " Sisanya biasanya butuh koreksi manual di tab PRD/Tasks — atau jalankan ulang tahap roadmap/tasks dengan preset yang lebih mahal." : " Sekarang bersih.");
    setStage("audit", state.docs.issues.length ? "err" : "done", "tambal " + total.applied + ", sisa " + state.docs.issues.length);
  }catch(e){
    if(e && e.name === "AbortError"){ setStage("audit","err","dibatalkan"); state.auditNote = "Penambalan dibatalkan. Hasil sebelum tambal tetap tersimpan."; }
    else { setStage("audit","err","gagal"); state.auditNote = "Penambalan gagal: " + String(e && e.message || e).slice(0,200); }
  }finally{
    saveDocs();
    el("runAll").disabled = false; el("rerunAll").disabled = false; el("stop").disabled = true; state.abort = null;
    draw("issues");
  }
}

export async function tambalKonvergen(cfg){
  const starter = starterAktif(cfg);
  normalisasiAliasBehavior(state.docs);
  tidyPlan();
  const initial = applyImprovingPatches(state.docs, {patches:[]}, {starter, extraIssues:lintPlanVerifications});
  const total = {beforeProblems:initial.beforeProblems, afterProblems:initial.beforeProblems, applied:0, rounds:0, skipped:[]};
  const MAX_ROUNDS = 5;
  while(total.afterProblems > 0 && total.rounds < MAX_ROUNDS){
    state.issues = collectPlanIssues(state.docs, starter);
    state.docs.issues = state.issues;
    setStage("audit", "run", "menambal ronde " + (total.rounds + 1) + "/" + MAX_ROUNDS + " · sisa " + total.afterProblems + " celah");
    const patch = await runStage("audit", cfg);
    const result = applyImprovingPatches(state.docs, patch, {starter, extraIssues:lintPlanVerifications});
    if(result.accepted){
      total.skipped.push(...result.skipped);
      state.docs.prd = result.prd; state.docs.roadmap = result.roadmap; state.docs.tasks = result.tasks;
      state.issues = result.issues; state.docs.issues = state.issues;
      total.applied += result.applied; total.rounds++;
      total.afterProblems = result.afterProblems;
      saveDocs();
      continue;
    }
    /* Batch rollback rescue: jika 1 patch bermasalah membuat seluruh batch ditolak,
       terapkan patch yang valid satu per satu agar perbaikan yang sudah benar tidak dibuang. */
    const rawList = (patch && Array.isArray(patch.patches)) ? patch.patches : [];
    let cherryApplied = 0;
    if(rawList.length > 1){
      for(const single of rawList){
        const one = applyImprovingPatches(state.docs, {patches:[single]}, {starter, extraIssues:lintPlanVerifications});
        if(one.accepted){
          state.docs.prd = one.prd; state.docs.roadmap = one.roadmap; state.docs.tasks = one.tasks;
          state.issues = one.issues; state.docs.issues = state.issues;
          total.applied += one.applied;
          total.afterProblems = one.afterProblems;
          cherryApplied += one.applied;
        } else if(one.skipped.length){
          total.skipped.push(one.skipped[0]);
        }
      }
    }
    if(cherryApplied > 0){
      total.rounds++;
      saveDocs();
      continue;
    }
    total.skipped.push(...result.skipped);
    break;
  }
  const checkFixes = sanitizePlanChecks(state.docs);
  if(checkFixes.length) state.autoFixes = (state.autoFixes || []).concat(checkFixes);
  state.issues = collectPlanIssues(state.docs, starter);
  state.docs.issues = state.issues;
  return total;
}

export async function callModel(messages, stage, cfg, controller){
  const signal = controller && controller.signal ? controller.signal : controller;
  if(cfg.provider === "demo"){
    await new Promise(r=>setTimeout(r, 260));
    if(signal && signal.aborted){ const err = new Error("dibatalkan"); err.name = "AbortError"; throw err; }
    return {text: JSON.stringify(DEMO[stage] || {}), usage:{}};
  }
  const model = (cfg.stageModels[stage] || "").trim();
  if(!model) throw new Error("stage " + stage + ": model belum dipilih");
  const url = cfg.baseUrl.replace(/\/$/,"") + "/chat/completions";
  const effortVal = String(cfg.reasoningEffort || "").toLowerCase();
  const mappedEffort = effortVal === "low" ? "low"
    : effortVal === "high" ? "high"
    : effortVal === "xhigh" ? "xhigh"
    : effortVal === "max" ? "high"
    : effortVal === "balance" ? "medium" : "";
  const makeBody = (useStream, includeEffort)=>{
    const body = {model, messages};
    if(useStream) body.stream = true;
    if(includeEffort && mappedEffort){
      if(cfg.provider === "openrouter"){
        body.reasoning = { effort: effortVal === "max" ? "high" : mappedEffort };
      } else {
        body.reasoning_effort = mappedEffort === "xhigh" ? "high" : mappedEffort;
      }
    }
    if(cfg.temperature != null) body.temperature = cfg.temperature;
    if(cfg.maxTokens) body.max_tokens = Math.round(cfg.maxTokens);
    if(cfg.seedMode) body.seed = seedFor(cfg);
    if(cfg.jsonMode) body.response_format = {type:"json_object"};
    return body;
  };
  const wantStream = cfg.stream !== false;
  const wantEffort = !!mappedEffort && effortVal !== "balance";
  const headers = {"Content-Type":"application/json"};
  if(cfg.apiKey){
    if(cfg.provider === "anthropic"){
      headers["x-api-key"] = cfg.apiKey;
      headers["anthropic-version"] = "2023-06-01";
      headers["anthropic-dangerous-direct-browser-access"] = "true";
    } else {
      headers.Authorization = "Bearer " + cfg.apiKey;
    }
  }
  if(cfg.provider === "openrouter"){ headers["HTTP-Referer"] = location.href || "http://localhost"; headers["X-Title"] = "PlanForge"; }
  const BATAS_PANGGILAN_MS = 240000;
  const ctrl = new AbortController();
  let timeout = false;
  const pewaktu = setTimeout(()=>{ timeout = true; ctrl.abort(); }, BATAS_PANGGILAN_MS);
  const henti = ()=>ctrl.abort();
  if(signal) signal.addEventListener("abort", henti, { once:true });
  const throwHttpError = (status, txt)=>{
    let msg = ""; try{ msg = String(JSON.parse(txt).error.message || ""); }catch(e){ msg = txt.slice(0,200); }
    const hint = status === 401 ? " (key salah/kedaluwarsa — cek atau tempel ulang)"
      : status === 402 ? (cfg.provider === "openrouter"
        ? " (kredit habis / batas kredit key tercapai / anggaran in-flight penuh — cek menu Credits DAN batas di menu Keys OpenRouter, lalu isi kredit atau pakai model :free)"
        : " (provider aktif menolak request: periksa saldo, batas penggunaan, dan konfigurasi akun provider tersebut)")
      : status === 403 ? " (provider menolak request karena batas akun, workspace, atau key — cek pengaturan provider)"
      : status === 429 ? (cfg.provider === "openrouter"
        ? " (kena rate limit OpenRouter; tunggu sebentar lalu coba lagi, terutama model :free)"
        : " (kena rate limit provider aktif; tunggu sebentar lalu coba lagi)")
      : status === 404 ? " (ID model tidak ada di katalog provider)" : "";
    throw new Error("HTTP " + status + hint + ": " + msg.slice(0, 260));
  };
  const throwLengthError = ()=>{
    const err = new Error("keluaran terpotong di tahap " + stage + " — " + (cfg.maxTokens
      ? "batas maks output " + cfg.maxTokens + " token kehabisan. Kosongkan kolom \"Maks output / tahap\" supaya model berhenti sendiri setelah selesai."
      : "tidak ada batas dari kita, jadi modelnya sendiri yang berhenti. Pakai model dengan konteks lebih besar atau pendekkan ide/batasanmu."));
    err.terpotong = true; err.stage = stage;
    throw err;
  };
  let res;
  try{
    let curStream = wantStream, curEffort = wantEffort;
    res = await fetch(url, {method:"POST", headers, body:JSON.stringify(makeBody(curStream, curEffort)), signal:ctrl.signal});
    if(!res.ok && (res.status === 400 || res.status === 422) && (curStream || curEffort)){
      const errTxt = await res.text();
      const badEffort = curEffort && /reasoning|effort|unknown|unrecognized|extra_forbidden/i.test(errTxt);
      const badStream = curStream && /stream/i.test(errTxt);
      if(badEffort || badStream){
        if(badEffort) curEffort = false;
        if(badStream) curStream = false;
        res = await fetch(url, {method:"POST", headers, body:JSON.stringify(makeBody(curStream, curEffort)), signal:ctrl.signal});
      } else {
        throwHttpError(res.status, errTxt);
      }
    }
    if(!res.ok){
      throwHttpError(res.status, await res.text());
    }
    const ctype = String((res.headers && typeof res.headers.get === "function" && res.headers.get("content-type")) || "").toLowerCase();
    if(ctype.includes("text/event-stream") && res.body && typeof res.body.getReader === "function"){
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "", text = "", finishReason = null, usage = {}, lastUiAt = 0;
      state._streamNote = "menghubungkan...";
      const flushLine = (rawLine)=>{
        const line = rawLine.trim();
        if(!line || line.startsWith(":") || !line.startsWith("data:")) return;
        const payload = line.slice(5).trim();
        if(!payload || payload === "[DONE]") return;
        let chunk;
        try{ chunk = JSON.parse(payload); }catch(e){ return; }
        if(chunk.error) throw new Error(String(chunk.error.message || JSON.stringify(chunk.error)).slice(0, 320));
        if(chunk.usage) usage = chunk.usage;
        const ch = chunk.choices && chunk.choices[0];
        if(!ch) return;
        const delta = ch.delta && typeof ch.delta.content === "string"
          ? ch.delta.content
          : (ch.message && typeof ch.message.content === "string" ? ch.message.content : "");
        if(delta){
          text += delta;
          const now = Date.now();
          if(now - lastUiAt >= 280){
            lastUiAt = now;
            const sz = text.length >= 1000 ? (text.length / 1000).toFixed(1) + "k" : String(text.length);
            state._streamNote = "menulis... " + sz + " kar";
            setStage(stage, "run", state._streamNote);
          }
        }
        if(ch.finish_reason) finishReason = ch.finish_reason;
      };
      while(true){
        const part = await reader.read();
        if(part.value){
          buf += dec.decode(part.value, { stream: !part.done });
          const lines = buf.split(/\r?\n/);
          buf = lines.pop() || "";
          for(const l of lines) flushLine(l);
        }
        if(part.done) break;
      }
      if(buf.trim()) flushLine(buf);
      if(finishReason === "length") throwLengthError();
      if(!text) throw new Error("respons tidak punya message.content" + (finishReason ? " (finish: " + finishReason + ", kemungkinan terpotong)" : ""));
      return {text, usage};
    }
    const txt = await res.text();
    let j; try{ j = JSON.parse(txt); }catch(e){ throw new Error("respons bukan JSON: " + txt.slice(0,200)); }
    if(j.error) throw new Error(String(j.error.message || JSON.stringify(j.error)).slice(0,320));
    const choice = (j.choices && j.choices[0]) || null;
    if(choice && choice.finish_reason === "length") throwLengthError();
    const text = choice && choice.message ? choice.message.content : null;
    if(!text) throw new Error("respons tidak punya message.content" + (choice && choice.finish_reason ? " (finish: " + choice.finish_reason + ", kemungkinan terpotong)" : ""));
    return {text, usage:j.usage || {}};
  }catch(e){
    if(timeout) throw new Error("model tidak menjawab dalam 240 detik — bisa karena antrean provider, model sedang sibuk, atau jaringan. Coba lagi, ganti model, atau klik Stop. Ini BUKAN tanda kredit habis (itu muncul sebagai HTTP 402).");
    throw e;
  }finally{
    clearTimeout(pewaktu);
    state._streamNote = "";
    if(signal) signal.removeEventListener("abort", henti);
  }
}

export function recordUsage(stage, model, usage){
  state.cost.push({stage, model, p:usage.prompt_tokens||0, c:usage.completion_tokens||0});
  const tot = state.cost.reduce((a,x)=>a+x.p+x.c, 0);
  let money = "";
  if(state.cost.every(x=>state.price[x.model])){
    const sum = state.cost.reduce((a,x)=>a + x.p*(state.price[x.model].prompt||0) + x.c*(state.price[x.model].completion||0), 0);
    money = " ≈ $" + sum.toFixed(5);
  }
  el("costStat").textContent = state.cost.map(x=>x.stage + " " + (x.p+x.c) + "t").join(" · ") + " — total " + tot + " token" + money;
}

export async function runStage(stage, cfg, focus){
  if(stage === "audit"){
    state.issues = collectPlanIssues(state.docs, starterAktif(cfg));
    state.docs.issues = state.issues;
  }
  setStage(stage, "run", focus ? (focus.label || "mikir…") : "mikir…");
  mulaiJam(stage);
  try{
  const msgs = buildStageMessages(stage, cfg, state.docs, focus);
  let out;
  try{
    out = await callModel(msgs, stage, cfg, state.abort);
  }catch(e){
    /* Model kecil kehabisan napas: ulang sekali lebih ringkas, bukan gagal mulu (task list & audit). */
    if(e && e.terpotong && cfg.provider !== "demo" && (stage === "tasks" || stage === "audit")){
      setStage(stage, "run", "terpotong — ulang lebih ringkas");
      const note = stage === "tasks"
        ? "Keluaranmu terpotong karena kepanjangan. Ulangi LEBIH RINGKAS: padatkan description jadi 1 kalimat, acceptance_criteria 1-2 butir, agent_hint satu kalimat, behavior cukup 2-3 check yang mengukur. JANGAN mengurangi jumlah task atau membuang fitur/requirement yang wajib ditutup — pendekkan tiap task, bukan potong cakupannya. Balas HANYA satu objek JSON utuh sesuai skema."
        : "Keluaranmu terpotong karena kepanjangan. Ulangi LEBIH RINGKAS: kirim patch hanya untuk celah yang paling penting dulu, tiap object secukupnya, jangan mengulang isi yang sudah benar. Balas HANYA satu objek JSON utuh sesuai skema patches.";
      msgs.push({role:"user", content:note});
      out = await callModel(msgs, stage, cfg, state.abort);
    } else throw e;
  }
  let parsed, tries = 0;
  while(true){
    try{ parsed = extractJson(out.text); break; }
    catch(e){
      if(++tries >= 2 || cfg.provider === "demo") throw e;
      setStage(stage, "run", "perbaikan JSON " + tries + "/2");
      msgs.push({role:"assistant", content:String(out.text).slice(0, 12000)});
      msgs.push({role:"user", content:"Balasanmu bukan objek JSON yang valid (" + e.message + "). Ulangi: keluarkan HANYA objek JSON sesuai skema, tanpa teks lain."});
      out = await callModel(msgs, stage, cfg, state.abort);
    }
  }
  const u = out.usage || {};
  recordUsage(stage, cfg.stageModels[stage], u);
  if(stage === "audit") return parsed;   // patch tidak disimpan sebagai dokumen; sudah diterapkan ke prd/roadmap/tasks
  if(stage === "tasks" && focus) return parsed;   // mode chunk: runAll yang mengakumulasi + menomori, jangan simpan per-chunk
  state.docs[stage] = parsed;
  saveDocs();
  return parsed;
  }finally{ hentiJam(); }
}

export const ERROR_HINTS = [
  ["401", "autentikasi provider ditolak. Periksa key, apakah sudah kedaluwarsa, dan spasi yang ikut ter-paste."],
  ["402", "provider aktif menolak request: periksa saldo, batas penggunaan, dan konfigurasi akun provider tersebut."],
  ["403", "key ini tidak boleh memanggil model itu (mis. model butuh persetujuan pemakaian). Ganti model atau aktifkan di dashboard."],
  ["404", "ID model tidak ada di provider itu. Jangan ketik manual — klik “Muat katalog model” lalu pilih dari daftar."],
  ["429", "kena rate limit. Tunggu 15–30 detik, jalankan lagi, atau pindah ke model lain untuk tahap yang berat."],
  ["502", "server provider sedang bermasalah. Coba model lain atau ulangi sebentar."],
  ["Failed to fetch", "browser tidak bisa mencapai API (sering karena CORS pada endpoint custom, jaringan terputus, atau base URL salah). OpenRouter dan Ollama lokal mendukung akses langsung dari browser; untuk endpoint custom yang memblokir CORS, jalankan lewat proxy lokal atau pakai OpenRouter."],
  ["AbortError", "run dibatalkan"],
  ["bukan JSON", "provider mengembalikan halaman HTML (sering berarti login/routing di jaringanmu memotong). Cek base URL."],
  ["terpotong", "model berhenti di batas token. Defaultnya sudah tanpa batas — kalau kamu mengisi “Maks output / tahap”, kosongkan lagi. Tahap yang sudah jadi tetap tersimpan, jadi jalankan ulang hanya melanjutkan yang belum."]
];

export function showError(e){
  if(state._ui) state._ui.enterDashboard(true);
  const msg = String((e && e.message) || e || "kesalahan tidak dikenal");
  const cfg = readCfg();
  const kreditHint = cfg.provider === "openrouter"
    ? "kredit atau batas key OpenRouter tercapai. Periksa menu Credits dan Keys, atau pilih model gratis."
    : "provider aktif menolak request. Periksa saldo, batas penggunaan, dan status layanan provider itu.";
  const running = el("rail").querySelector(".stage.run");
  const at = running ? running.dataset.k : "?";
  if(running) setStage(at, "err", "gagal");
  const low = msg.toLowerCase();
  const hints = ERROR_HINTS.filter(h=>low.includes(h[0].toLowerCase()))
    .map(h=>"<li>" + escA(h[0] === "402" ? kreditHint : h[1]) + "</li>");
  const arahanProvider = cfg.provider === "openrouter"
    ? "<li>Untuk OpenRouter: base URL harus <code>https://openrouter.ai/api/v1</code> dan ID model memakai format <code>publisher/nama-model</code>.</li>"
      + "<li>Model gratis di OpenRouter berakhiran <code>:free</code>. Centang hanya model gratis di modal BYOK jika kreditmu kosong.</li>"
    : "<li>Periksa base URL, autentikasi, saldo, dan kuota di pengaturan provider yang sedang dipilih.</li>";
  const stageKey = ["clarify","prd","roadmap","tasks","audit"].includes(at) ? at : "clarify";
  const stageNames = { clarify:"Brief & Clarify", prd:"PRD", roadmap:"Roadmap", tasks:"Task List", audit:"Cek Rencana" };
  const stageLabel = stageNames[stageKey] || at;
  const icRef = '<svg class="ic" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>';
  const icKey = '<svg class="ic" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z"/><circle cx="16.5" cy="7.5" r=".5" fill="currentColor"/></svg>';
  el("out").innerHTML = "<div class='err-recovery-card'>"
    + "<div class='err-recovery-head'>"
    + "<span class='err-stage-badge'>Tahap " + escA(at === "?" ? "pipeline" : stageLabel) + " berhenti</span>"
    + "<h1>Run berhenti" + (at === "?" ? "" : " di tahap <code>" + escA(at) + "</code>") + "</h1>"
    + "<p class='hint' style='margin:4px 0 0'>Tahap yang sudah selesai sebelumnya tetap aman tersimpan. Kamu bisa langsung ganti model tahap ini lalu coba lagi.</p>"
    + "</div>"
    + "<pre class='bad'>" + escA(msg.slice(0, 700)) + "</pre>"
    + "<div class='err-recovery-actions'>"
    + "<button type='button' class='go' data-act='retryStage' data-stage='" + escA(stageKey) + "'>" + icRef + "<span>Coba lagi tahap " + escA(stageLabel) + "</span></button>"
    + "<button type='button' data-act='pickStageModel' data-stage='" + escA(stageKey) + "'>" + icKey + "<span>Ganti model tahap " + escA(stageLabel) + "</span></button>"
    + "</div>"
    + (hints.length ? "<h2>Kemungkinan penyebab &amp; solusi</h2><ul>" + hints.join("") + "</ul>" : "")
    + "<h2>Cek cepat</h2><ul>"
    + "<li>Klik <b>Ganti model tahap " + escA(stageLabel) + "</b> untuk mencoba model lain yang lebih stabil atau tes koneksi API key.</li>"
    + "<li>Coba ganti provider ke <b>Demo offline</b> untuk memastikan alur aplikasi berjalan normal.</li>"
    + arahanProvider + "</ul></div>";
  if(state._ui) state._ui.syncDashboard();
}

/* Kuesioner discovery 5-slot: jeda runAll sampai user menjawab atau melewati.
   Resolve dengan [{question_id, answer}] (answer kosong = dilewati); reject AbortError
   kalau tombol Stop ditekan. Wording & opsi datang dari model (tidak tepercaya) -> di-esc. */
export function tanyaUser(clarify){
  if(state._ui) state._ui.enterDashboard(true);
  const slot = Array.isArray(clarify && clarify.questions) ? clarify.questions : [];
  const ekstra = Array.isArray(clarify && clarify.ai_questions) ? clarify.ai_questions : [];
  const qs = slot.concat(ekstra);
  return new Promise((resolve, reject)=>{
    let selesai = false;
    const out = el("out");
    const idOf = (q,i)=>String(q && q.id || ((i < slot.length ? "Q-" : "A-") + String(i < slot.length ? i+1 : i-slot.length+1).padStart(3,"0")));
    const blok = qs.map((q,i)=>{
      const id = idOf(q,i);
      const tipe = q.type === "multi" ? "multi" : q.type === "single" ? "single" : "text";
      const opts = (Array.isArray(q.options) ? q.options : []).map(o=>String(o==null?"":o).trim()).filter(Boolean);
      const numLabel = String(i + 1).padStart(2, "0");
      const modeHint = tipe === "multi" ? "Pilih beberapa" : (tipe === "single" ? "Pilih satu" : "Jawaban singkat");
      let isi;
      if(tipe === "text" || !opts.length){
        isi = "<input type='text' class='q-text-input' data-role='text' data-qid='"+esc(id)+"' placeholder='Tulis jawaban singkatmu di sini...'>";
      } else {
        const nama = "q-" + i;
        const kotak = tipe === "single" ? "radio" : "checkbox";
        const nm = tipe === "single" ? " name='"+nama+"'" : "";
        const pilih = opts.map(o=>{
          const v = esc(o);
          return "<label class='opt'><input type='"+kotak+"'"+nm+" data-role='opt' data-qid='"+esc(id)+"' value=\""+v+"\"><span class='opt-label'>"+v+"</span></label>";
        }).join("");
        const other = "<div class='other'><label class='opt opt-other-toggle'><input type='"+kotak+"'"+nm+" data-role='opt' data-qid='"+esc(id)+"' value='__other__'><span class='opt-label'>Lainnya</span></label>"
          + "<input type='text' class='q-other-input' data-role='other' data-qid='"+esc(id)+"' placeholder='Tulis opsi sendiri...'></div>";
        isi = "<div class='q-opts-grid'>" + pilih + "</div>" + other;
      }
      return "<div class='q' data-q='"+i+"' data-qid='"+esc(id)+"' data-type='"+tipe+"'>"
        + "<div class='q-head'>"
        + "<div class='q-head-left'><span class='q-num'>"+numLabel+"</span><span class='pill'>"+esc(i < slot.length ? (q.slot || ("Q-"+(i+1))) : "AI bingung")+"</span><span class='q-mode-tag'>"+modeHint+"</span></div>"
        + "<label class='skip'><input type='checkbox' data-role='skip' data-qid='"+esc(id)+"'><span>Lewati</span></label>"
        + "</div>"
        + "<p class='q-title'><b>"+esc(q.question||"")+"</b></p>"
        + (i >= slot.length && q.why ? "<p class='hint q-why'>Alasan ditanya: "+esc(q.why)+"</p>" : "")
        + "<div class='q-body'>" + isi + "</div>"
        + "</div>";
    }).join("");
    out.innerHTML = "<div class='q-wizard'>"
      + "<div class='q-wizard-head'>"
      + "<div class='q-wizard-copy'>"
      + "<span class='q-kicker'>Discovery Brief</span>"
      + "<h1>" + qs.length + " pertanyaan cepat sebelum PRD</h1>"
      + "<p class='hint' style='margin:4px 0 0'>Untuk <b>"+esc(clarify.project_name||"proyekmu")+"</b>"+(clarify.one_liner?" — "+esc(clarify.one_liner):"")+". Jawabanmu menjadi dasar utama PRD; pertanyaan yang dilewati otomatis memakai asumsi terbaik AI.</p>"
      + "</div>"
      + "<div class='q-counter-box'><span class='q-counter-pill' id='qCounter'>0/"+qs.length+" terjawab</span></div>"
      + "</div>"
      + "<div class='meter-track q-meter' aria-hidden='true'><div class='meter-fill' id='qProgressFill' style='width:0%'></div></div>"
      + "<div id='qForm'>"+blok+"</div>"
      + "<div class='q-wizard-foot'>"
      + "<button id='qLewati' type='button' class='btn-ghost-foot'>Lewati semua — pakai tebakan model</button>"
      + "<button class='go' id='qKirim' type='button'>Kirim jawaban &amp; lanjut PRD &rarr;</button>"
      + "</div></div>";
    const baca = ()=>{
      const jawab = [];
      out.querySelectorAll(".q").forEach(b=>{
        const id = b.dataset.qid, tipe = b.dataset.type;
        const skip = b.querySelector("[data-role='skip']").checked;
        let ans = "";
        if(!skip){
          if(tipe === "text" || !b.querySelector("[data-role='opt']")){
            const t = b.querySelector("[data-role='text']"); ans = t ? String(t.value||"").trim() : "";
          } else {
            const dipilih = [...b.querySelectorAll("[data-role='opt']")].filter(x=>x.checked).map(x=>x.value);
            const lainEl = b.querySelector("[data-role='other']");
            const lain = lainEl ? String(lainEl.value||"").trim() : "";
            const vals = dipilih.filter(v=>v !== "__other__");
            if(dipilih.includes("__other__") && lain) vals.push(lain);
            ans = vals.join("; ");
          }
        }
        jawab.push({question_id:id, answer:ans});
      });
      return jawab;
    };
    const counter = ()=>{
      const n = baca().filter(a=>a.answer).length;
      const c = out.querySelector("#qCounter"); if(c) c.textContent = n + "/" + qs.length + " terjawab";
      const fill = out.querySelector("#qProgressFill");
      if(fill) fill.style.width = (qs.length ? Math.round((n / qs.length) * 100) : 0) + "%";
    };
    const bersih = ()=>{
      out.removeEventListener("input", onInput);
      out.removeEventListener("change", onChange);
      if(state.abort) state.abort.signal.removeEventListener("abort", onAbort);
    };
    const kirim = (jawab)=>{ if(selesai) return; selesai = true; bersih(); resolve(jawab); };
    const onAbort = ()=>{ if(selesai) return; selesai = true; bersih(); const e = new Error("run dibatalkan"); e.name = "AbortError"; reject(e); };
    const onInput = (e)=>{
      const t = e && e.target;
      if(t && t.dataset && t.dataset.role === "other" && t.value.trim()){
        const b = t.closest(".q");
        const otherOpt = b && b.querySelector("[data-role='opt'][value='__other__']");
        if(otherOpt && !otherOpt.checked) otherOpt.checked = true;
      }
      counter();
    };
    const onChange = (e)=>{
      const t = e.target;
      if(t && t.dataset && t.dataset.role === "skip"){
        const b = t.closest(".q");
        if(b){ b.dataset.disabled = t.checked ? "1" : "0"; b.querySelectorAll("input:not([data-role='skip'])").forEach(x=>{ x.disabled = t.checked; }); }
      }
      counter();
    };
    out.addEventListener("input", onInput);
    out.addEventListener("change", onChange);
    out.querySelector("#qKirim").addEventListener("click", ()=>kirim(baca()));
    out.querySelector("#qLewati").addEventListener("click", ()=>kirim(qs.map((q,i)=>({question_id:idOf(q,i), answer:""}))));
    if(state.abort){
      if(state.abort.signal.aborted) onAbort();
      else state.abort.signal.addEventListener("abort", onAbort, { once:true });
    }
    counter();
  });
}

export async function runAll(force){
  const cfg = readCfg();
  if(!cfg.idea.trim()){
    if(state._ui) state._ui.showIdeaError("Tulis deskripsi ide proyek terlebih dahulu sebelum menjalankan generate.");
    else { el("idea").focus(); alert("Tulis idenya dulu, meski singkat."); }
    return;
  }
  if(state._ui) state._ui.clearIdeaError();
  const missingModels = ["clarify","prd","roadmap","tasks","audit"].filter(s=>!(cfg.stageModels && cfg.stageModels[s]));
  const needsKey = cfg.provider !== "demo" && !!(PROFILES[cfg.provider] || {}).needsKey;
  const badUrl = cfg.provider !== "demo" && !/^https?:\/\/|^http:\/\/localhost/.test(cfg.baseUrl);
  if((needsKey && !cfg.apiKey) || (needsKey && state.keyStatus === "invalid") || badUrl || (cfg.provider !== "demo" && missingModels.length)){
    if(state._ui) state._ui.openValidation({ needsKey, hasKey:!!cfg.apiKey, keyStatus:state.keyStatus, badUrl, missingModels, requireTest:false });
    else { el("apiKey").focus(); alert("API key atau konfigurasi model belum lengkap."); }
    return;
  }
  if(state._ui) state._ui.enterDashboard();
  persist();
  let reuse = !!cfg.reuse && !force;
  const stale = staleReasons();
  if(reuse && stale.length){
    if(!confirm("Hasil yang tersimpan mungkin tidak cocok lagi: " + stale.join(" · ") + ".\n\nOK = tetap pakai hasil yang ada, hanya lanjutkan tahap yang belum\nBatal = buang hasil lama dan ulang semua tahap")) reuse = false;
  }
  const willOverwrite = MAIN_STAGES.filter(s=>hasStage(s) && !(reuse && hasStage(s)));
  if(willOverwrite.length) pushHistory("sebelum ulang: " + willOverwrite.join(", "));
  if(willOverwrite.length){
    state.autoFixes = []; state.auditNote = null;
    for(const s of willOverwrite) delete state.docs[s];
    state.issues = []; saveDocs();
  }
  state.abort = new AbortController();
  state.cost = []; el("costStat").textContent = "";
  el("runAll").disabled = true; el("rerunAll").disabled = true; el("stop").disabled = false;
  if(state._ui) state._ui.syncStatus();
  let ran = 0, reused = 0;
  try{
    for(const s of MAIN_STAGES){
      if(reuse && hasStage(s)){ reused++; setStage(s, "done", "dipakai lagi"); continue; }
      if(s === "tasks"){
        const chunks = taskChunks(state.docs.roadmap, state.docs.prd);
        if(chunks.length){
          let acc = [];
          for(let ci=0; ci<chunks.length; ci++){
            const focus = Object.assign({}, chunks[ci], {
              existingIds: acc.map(t=>t.id),
              startId: "T-" + String(acc.length+1).padStart(3,"0"),
              label: "milestone " + (ci+1) + "/" + chunks.length
            });
            const part = await runStage("tasks", cfg, focus);
            acc = mergeTaskChunk(acc, (part && part.tasks) || []);
            state.docs.tasks = {tasks: acc}; saveDocs();
            draw(el("tabs").querySelector(".tab.on").dataset.view);
          }
        } else {
          await runStage("tasks", cfg);
        }
        ran++;
      } else {
        await runStage(s, cfg); ran++;
        if(s === "clarify"){
          const cd = state.docs.clarify || {};
          if(cfg.provider !== "demo" && cfg.clarifyInteraktif && ((Array.isArray(cd.questions) && cd.questions.length) || (Array.isArray(cd.ai_questions) && cd.ai_questions.length))){
            setStage("clarify", "run", "menunggu jawabanmu…");
            draw("clarify");
            const jawab = await tanyaUser(cd);
            terapkanJawabanClarify(cd, jawab);
            state.docs.clarify = cd; saveDocs();
          }
        }
      }
      const dd = state.docs[s] || {};
      const note = s === "clarify" ? ((dd.assumptions||[]).length + " asumsi")
        : s === "prd" ? ((dd.requirements||[]).length + " requirement")
        : s === "roadmap" ? ((dd.milestones||[]).length + " milestone")
        : ((dd.tasks||[]).length + " task");
      setStage(s, "done", note);
      draw(el("tabs").querySelector(".tab.on").dataset.view);
    }
    if(ran){ state.ideaFp = ideaFp(); state.genBy = cfg.provider; }  // rekam ide+provider hanya kalau ada tahap yang benar-benar dibuat ulang
    // rapikan dulu (gratis, deterministik) — baru validator, supaya model tidak dibayar untuk kerjaan string
    const nz = tidyPlan();
    state.issues = collectPlanIssues(state.docs, starterAktif(cfg));
    state.docs.issues = state.issues;
    const beforeIssues = state.docs.issues.length;
    if(nz.fixes.length) state.auditNote = "Rapikan otomatis: " + nz.fixes.length + " koreksi bentuk (ID, nama fitur, status task) — celah " + beforeIssues + " → " + state.issues.length + ".";
    if(state.docs.issues.length && cfg.provider !== "demo" && el("autoTambal").checked){
      setStage("audit", "run", state.docs.issues.length + " celah");
      const total = await tambalKonvergen(cfg);
      tidyPlan();
      state.issues = collectPlanIssues(state.docs, starterAktif(cfg));
      state.docs.issues = state.issues;
      state.auditNote = (nz.fixes.length ? state.auditNote + " " : "") + "Cek rencana: " + total.applied + " patch diterapkan dalam "
        + total.rounds + " ronde, celah " + total.beforeProblems + " → " + state.docs.issues.length + "."
        + (total.skipped.length ? " " + total.skipped.slice(0,3).join("; ") + "." : "")
        + (state.docs.issues.length ? " Sisanya perlu dilihat manual di tab Cek rencana." : " Sekarang bersih.");
      setStage("audit", state.docs.issues.length ? "err" : "done", "tambal " + total.applied + ", sisa " + state.docs.issues.length);
    } else {
      setStage("audit", state.docs.issues.length ? "err" : "done", state.docs.issues.length
        ? state.docs.issues.length + " celah — klik 'Minta AI tambal' di tab Runner/Cek rencana (otomatis dimatikan)"
        : (nz.fixes.length ? "rapi lewat rapikan otomatis" : "bersih"));
    }
    saveDocs();
    drawActions();
    el("costStat").textContent = (reused ? reused + " tahap dipakai lagi · " : "") + ran + " tahap dijalankan";
    showView(state.docs.issues.length ? "issues" : "tasks");   // tab ikut berpindah, tidak cuma isinya
  }catch(e){
    saveDocs();
    if(e.name === "AbortError"){
      for(const s of STAGES) setStage(s.key, hasStage(s.key) ? "done" : "", hasStage(s.key) ? "tersimpan" : "dibatalkan");
      el("out").innerHTML = "<h1>Dibatalkan di tengah</h1><p class='hint'>Tahap yang sudah jadi tetap tersimpan, jadi tombol <b>Jalankan pipeline</b> tinggal melanjutkan dari yang belum.</p>";
    } else showError(e);
  }finally{
    hentiJam();
    el("runAll").disabled = false; el("rerunAll").disabled = false; el("stop").disabled = true; state.abort = null;
    if(state._ui) state._ui.syncDashboard();
  }
}
