/* PlanForge UI entry point. Imports stay in baseline order; bootstrap below coordinates startup. */
import { PROFILES, STAGE_MODEL_DEFAULT, KEY_NAME, CFG_NAME, STATE_NAME, HIST_NAME, GATES_NAME, PKG_NAME } from "./app/state.mjs";
import { el } from "./app/dom.mjs";
import { state, num, readCfg, readStageModels, readKeyRecord, keyFor, persist, restore, MAIN_STAGES, hasStage, doneStages, saveDocs, ideaFp, staleReasons, updateSavedLabel, readHistory, pushHistory } from "./app/state.mjs";
import { restorePrev, clearDocs } from "./app/actions.mjs";
import { refreshRail } from "./app/views.mjs";
import { seedFor, STAGE_KEYS } from "./app/state.mjs";
import { PRESETS, STAGE_TOKEN_GUESS, IDR, priceOf, fmtMoney } from "./app/model-picker.mjs";
import { escA } from "./app/dom.mjs";
import { perM, shortName, currentModels, renderStageModelInputs, setStageModel, openPicker, modelMatches, renderModelList, updateCostGuess, cekKredit } from "./app/model-picker.mjs";
import { tabs, rail, setStage, jamTahap, mulaiJam, hentiJam, showView, draw } from "./app/views.mjs";
import { simpanBehavior } from "./app/actions.mjs";
import { getGatePath } from "./app/runner-config.mjs";
import { tidyPlan } from "./app/state.mjs";
import { outAction } from "./app/actions.mjs";
import { tambalNow, tambalKonvergen } from "./app/pipeline.mjs";
import { drawActions } from "./app/views.mjs";
import { copyText, dl, bundleFiles, exportBundle, githubPanel, githubPushNow } from "./app/artifacts.mjs";
import { loadGates, saveGates, gates, resetGates, pkgDir, savePkgDir, pkgOpts, setGatePath, applyAgentPreset, workerPresetGuess } from "./app/runner-config.mjs";
import { esc } from "./app/dom.mjs";
import { renderPanduan } from "./app/views.mjs";
import { renderRunner } from "./app/runner-view.mjs";
import { ensureWorkerSource, argLines } from "./app/runner-config.mjs";
import { downloadRunnerPackage } from "./app/actions.mjs";
import { connectBaca, connectTulisFile, connectConn, IDB_NAME, IDB_KEY, bukaIdb, simpanKoneksi, bacaKoneksi, perluSinkron } from "./app/connect.mjs";
import { connectSinkron, connectPilih, connectCek, connectTulis, connectBatal } from "./app/connect-flow.mjs";
import { connectPanel } from "./app/connect.mjs";
import { bacaProgres } from "./app/connect-flow.mjs";
import { progresPanel } from "./app/connect.mjs";
import { callModel, recordUsage, runStage, ERROR_HINTS, showError, tanyaUser, runAll } from "./app/pipeline.mjs";
import { loadModels, applyManual } from "./app/model-picker.mjs";

(function(){
  const IS_DEV = (typeof window !== "undefined" && typeof window.__PLANFORGE_DEV__ === "boolean")
    ? window.__PLANFORGE_DEV__
    : (["localhost", "127.0.0.1", ""].includes(location.hostname) || location.protocol === "file:");

  let lastTrigger = null;
  let toastTimer = null;
  let activeScene = "night";
  let lastProvider = "openrouter";
  const SESSIONS_KEY = "planforge.sessions.v1";
  const ACTIVE_SESSION_KEY = "planforge.activeSession";
  let sessions = [];
  let suppressSessionSync = false;
  let autoProgresTimer = null;

  /* Non-blocking webfont enhancement over HTTP(S) only; file:// renders instantly with local fallback. */
  if(location.protocol.indexOf("http") === 0 && typeof navigator !== "undefined" && navigator.onLine !== false){
    try{
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.media = "print";
      link.href = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap";
      link.onload = ()=>{ link.media = "all"; };
      document.head.appendChild(link);
    }catch(e){}
  }

  function showToast(msg){
    const t = el("toast");
    if(!t) return;
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(()=>t.classList.remove("show"), 2600);
  }

  /* ==================== VENDOR SVG LOGOS & CLEAN MODEL FORMATTING ==================== */
  function formatModelName(modelId){
    const raw = String(modelId || "").trim();
    if(!raw) return "";
    const noPrefix = raw.includes("/") ? raw.slice(raw.lastIndexOf("/") + 1) : raw;
    const noVariant = noPrefix.replace(/:(?:free|extended|beta|thinking|online)$/i, "");
    const noDate = noVariant
      .replace(/-(?:20\d{2}-\d{2}-\d{2}|20\d{6}|\d{4})$/, "")
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return (noDate || noVariant).toUpperCase();
  }

  function getVendorLogoSvg(modelId){
    const s = String(modelId || "").toLowerCase();
    if(/deepseek/.test(s)){
      return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4.5 14.5c1.8-4.4 5.5-7 9.8-7 2.8 0 4.9 1.1 5.7 3.1-1.9-.2-3.4.5-4.3 1.9 1.6.3 2.9 1.2 3.6 2.6-2.3 1.7-5.6 2.4-8.8 1.9-3-.5-5-1.4-6-2.5Z" stroke="#60a5fa" stroke-width="1.7" stroke-linejoin="round"/><circle cx="13.5" cy="11.2" r="1.1" fill="#60a5fa"/></svg>';
    }
    if(/z-ai|glm|zhipu/.test(s)){
      return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 6h14l-11 12h11" stroke="#a78bfa" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="18.5" cy="6" r="1.4" fill="#a78bfa"/></svg>';
    }
    if(/qwen|qwq/.test(s)){
      return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><polygon points="12,3 20,7.5 20,16.5 12,21 4,16.5 4,7.5" stroke="#818cf8" stroke-width="1.7" stroke-linejoin="round"/><path d="M12 8.5a3.5 3.5 0 1 0 2.5 5.9l2 2" stroke="#c7d2fe" stroke-width="1.7" stroke-linecap="round"/></svg>';
    }
    if(/moonshot|kimi/.test(s)){
      return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M15.8 4.6a7.8 7.8 0 1 0 3.6 13.7 6.4 6.4 0 0 1-3.6-13.7Z" stroke="#e2e8f0" stroke-width="1.7" stroke-linejoin="round"/><path d="M17.5 5.5v3M16 7h3" stroke="#93c5fd" stroke-width="1.5" stroke-linecap="round"/></svg>';
    }
    if(/google|gemini|gemma/.test(s)){
      return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3c1.2 4.8 4.2 7.8 9 9-4.8 1.2-7.8 4.2-9 9-1.2-4.8-4.2-7.8-9-9 4.8-1.2 7.8-4.2 9-9Z" stroke="#7dd3fc" stroke-width="1.7" stroke-linejoin="round"/></svg>';
    }
    if(/openai|gpt-|(^|\/)o[134](-|$)|codex/.test(s)){
      return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="7.5" stroke="#34d399" stroke-width="1.6"/><path d="M12 4.5v15M5.5 8.2l13 7.6M18.5 8.2l-13 7.6" stroke="#34d399" stroke-width="1.4" stroke-linecap="round"/></svg>';
    }
    if(/anthropic|claude|sonnet|opus|haiku/.test(s)){
      return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3.5v17M4.5 12h15M6.7 6.7l10.6 10.6M17.3 6.7 6.7 17.3" stroke="#f6a98a" stroke-width="1.7" stroke-linecap="round"/></svg>';
    }
    if(/nvidia|nemotron/.test(s)){
      return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3.5 12c2.5-4.3 5.8-6.4 9.5-6.4 4.1 0 6.8 2.4 7.5 6.4-.8 4-3.7 6.4-7.8 6.4-3.2 0-5.8-1.6-7.2-4.2" stroke="#84cc16" stroke-width="1.7" stroke-linecap="round"/><path d="M8.5 12c1.2-2.1 2.8-3 4.6-3 2 0 3.4 1.2 3.8 3-.5 1.8-1.8 3-3.8 3-1.4 0-2.5-.6-3.2-1.7" stroke="#bef264" stroke-width="1.6" stroke-linecap="round"/></svg>';
    }
    if(/meta|llama/.test(s)){
      return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4.5 14.2c0-3.2 1.8-6.2 4-6.2 1.8 0 2.7 1.7 3.5 3.6.8-1.9 1.7-3.6 3.5-3.6 2.2 0 4 3 4 6.2 0 2-1.1 3.3-2.6 3.3-1.6 0-2.8-1.4-4.9-4.7-2.1 3.3-3.3 4.7-4.9 4.7-1.5 0-2.6-1.3-2.6-3.3Z" stroke="#60a5fa" stroke-width="1.7" stroke-linejoin="round"/></svg>';
    }
    if(/minimax/.test(s)){
      return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 16V9.5L8.5 14 12 8l3.5 6L20 9.5V16" stroke="#f472b6" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    }
    if(/mistral|mixtral|codestral/.test(s)){
      return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 6h3v3H4zM17 6h3v3h-3zM4 10.5h6v3H4zM14 10.5h6v3h-6zM4 15h3v3H4zM10.5 15h3v3h-3zM17 15h3v3h-3z" fill="#fb923c"/></svg>';
    }
    return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2.5" stroke="currentColor" stroke-width="1.6"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
  }

  function getCuratedModels(provider){
    const map = {
      nvidia: [
        { id:"nvidia/llama-3.3-nemotron-super-49b-v1", context_length:128000 },
        { id:"nvidia/llama-3.1-nemotron-ultra-253b-v1", context_length:128000 },
        { id:"deepseek-ai/deepseek-r1", context_length:128000 },
        { id:"deepseek-ai/deepseek-v3.2", context_length:128000 },
        { id:"qwen/qwen3-coder-480b-a35b-instruct", context_length:256000 },
        { id:"qwen/qwq-32b", context_length:128000 },
        { id:"mistralai/mistral-large-2-instruct", context_length:128000 },
        { id:"meta/llama-3.3-70b-instruct", context_length:128000 }
      ],
      openai: [
        { id:"gpt-5", context_length:256000 },
        { id:"gpt-4.1", context_length:1000000 },
        { id:"gpt-4.1-mini", context_length:1000000 },
        { id:"o4-mini", context_length:200000 },
        { id:"o3-mini", context_length:200000 }
      ],
      gemini: [
        { id:"gemini-2.5-pro", context_length:1000000 },
        { id:"gemini-2.5-flash", context_length:1000000 },
        { id:"gemini-2.5-flash-lite", context_length:1000000 }
      ],
      anthropic: [
        { id:"claude-sonnet-4", context_length:200000 },
        { id:"claude-opus-4", context_length:200000 },
        { id:"claude-3-7-sonnet", context_length:200000 }
      ],
      groq: [
        { id:"llama-3.3-70b-versatile", context_length:128000 },
        { id:"qwen-qwq-32b", context_length:128000 },
        { id:"deepseek-r1-distill-llama-70b", context_length:128000 }
      ],
      deepseek: [
        { id:"deepseek-chat", context_length:128000 },
        { id:"deepseek-reasoner", context_length:128000 }
      ],
      together: [
        { id:"deepseek-ai/DeepSeek-V3", context_length:128000 },
        { id:"deepseek-ai/DeepSeek-R1", context_length:128000 },
        { id:"Qwen/Qwen2.5-Coder-32B-Instruct", context_length:128000 },
        { id:"meta-llama/Llama-3.3-70B-Instruct-Turbo", context_length:128000 }
      ],
      openrouter: [
        { id:"deepseek/deepseek-v4.1-flash", context_length:128000 },
        { id:"qwen/qwen3-coder-flash", context_length:256000 },
        { id:"z-ai/glm-5.3-flash", context_length:128000 },
        { id:"moonshotai/kimi-k2.6", context_length:200000 },
        { id:"google/gemini-2.5-flash", context_length:1000000 },
        { id:"anthropic/claude-sonnet-4", context_length:200000 }
      ]
    };
    return map[provider] || [];
  }

  /* ==================== REASONING EFFORT TIER SELECTOR ==================== */
  function supportsExtendedReasoning(modelId){
    return /(^|\/)(o1|o3|o4|gpt-5|codex)|claude-(3[.-]7|4)|sonnet-4|opus-4|deepseek-(r1|v4|reasoner)|gemini-(2\.5|3)|nemotron|qwq|qwen3/i.test(String(modelId || ""));
  }

  function syncEffortBar(){
    const bar = el("effortBar");
    if(!bar) return;
    const activeStage = state.pickerStage || "clarify";
    const activeModel = currentModels()[activeStage] || "";
    const ext = supportsExtendedReasoning(activeModel);
    if(!ext && (state.reasoningEffort === "xhigh" || state.reasoningEffort === "max")){
      state.reasoningEffort = "high";
    }
    const cur = state.reasoningEffort || "balance";
    bar.querySelectorAll("[data-effort]").forEach(btn=>{
      const ef = btn.dataset.effort;
      if(ef === "xhigh" || ef === "max") btn.hidden = !ext;
      btn.classList.toggle("on", ef === cur);
    });
  }

  function setTestModelUi(status, text){
    const box = el("testModelStat"), lbl = el("testModelText");
    if(box) box.dataset.state = status || "idle";
    if(lbl) lbl.textContent = text || "Belum dites";
  }

  async function testActiveModel(){
    const cfg = readCfg();
    const activeStage = state.pickerStage || "clarify";
    const model = (cfg.stageModels && cfg.stageModels[activeStage] || "").trim();
    if(cfg.provider === "demo"){
      setTestModelUi("ok", "Demo siap · 0 ms");
      return;
    }
    if(!model){
      setTestModelUi("err", "Pilih model tahap " + activeStage + " dulu");
      return;
    }
    if((PROFILES[cfg.provider] || {}).needsKey && !cfg.apiKey){
      setTestModelUi("err", "API key belum diisi");
      if(el("apiKey")) el("apiKey").focus();
      return;
    }
    const btn = el("btnTestModel");
    if(btn) btn.disabled = true;
    setTestModelUi("testing", "Menguji " + formatModelName(model) + "...");
    const t0 = performance.now();
    const ctrl = new AbortController();
    const timer = setTimeout(()=>ctrl.abort(), 25000);
    try{
      const base = cfg.baseUrl.replace(/\/$/, "");
      const headers = { "Content-Type": "application/json" };
      let url = base + "/chat/completions";
      let payload = { model, messages: [{ role: "user", content: "Reply with OK" }], max_tokens: 8, stream: false };
      if(cfg.provider === "anthropic"){
        url = base + "/messages";
        headers["x-api-key"] = cfg.apiKey;
        headers["anthropic-version"] = "2023-06-01";
        headers["anthropic-dangerous-direct-browser-access"] = "true";
        payload = { model, max_tokens: 8, messages: [{ role: "user", content: "Reply with OK" }] };
      } else {
        if(cfg.apiKey) headers.Authorization = "Bearer " + cfg.apiKey;
        if(cfg.provider === "openrouter"){ headers["HTTP-Referer"] = location.href || "http://localhost"; headers["X-Title"] = "PlanForge"; }
      }
      const res = await fetch(url, { method: "POST", headers, body: JSON.stringify(payload), signal: ctrl.signal });
      const ms = Math.max(1, Math.round(performance.now() - t0));
      if(!res.ok){
        const errTxt = await res.text().catch(()=>"");
        let detail = "";
        try{ detail = String(JSON.parse(errTxt).error.message || ""); }catch(e){ detail = errTxt.slice(0, 70); }
        if(res.status === 401 || res.status === 403){
          state.keyStatus = "invalid";
          state.keyError = "HTTP " + res.status;
        }
        setTestModelUi("err", "Gagal HTTP " + res.status + (detail ? " · " + detail.slice(0, 48) : ""));
        syncStatus();
        return;
      }
      state.keyStatus = "verified";
      state.keyError = "";
      setTestModelUi("ok", "Berhasil · " + ms + " ms");
      syncStatus();
    }catch(e){
      const msg = e && e.name === "AbortError" ? "Timeout 25 dtk" : String(e && e.message || e).slice(0, 60);
      setTestModelUi("err", "Gagal · " + (/Failed to fetch/i.test(msg) ? "CORS/jaringan ditolak" : msg));
    }finally{
      clearTimeout(timer);
      if(btn) btn.disabled = false;
    }
  }

  /* ==================== ENVIRONMENT FLAG (IS_DEV) ==================== */
  function applyEnvFlags(){
    if(IS_DEV) return;
    if(el("modeSegPill")) el("modeSegPill").hidden = true;
    if(el("btnQuickDemo")) el("btnQuickDemo").hidden = true;
    if(el("valUseDemo")) el("valUseDemo").hidden = true;
    const demoOpt = el("provider") && el("provider").querySelector('option[value="demo"]');
    if(demoOpt){ demoOpt.hidden = true; demoOpt.disabled = true; }
    if(el("provider") && el("provider").value === "demo"){
      el("provider").value = "openrouter";
      el("provider").onchange();
    }
  }

  function isNarrow(){ return window.matchMedia && window.matchMedia("(max-width: 960px)").matches; }

  function closeAllPopovers(){
    ["landingOptionsPanel", "popStarter", "popStudioMore", "popAccount"].forEach(id=>{
      const p = el(id);
      if(p) p.hidden = true;
    });
    ["btnToggleBriefOpts", "btnStarterPill", "btnStudioMore", "btnAccountCard"].forEach(id=>{
      const b = el(id);
      if(b) b.setAttribute("aria-expanded", "false");
    });
  }

  /* ==================== MULTI-SESSION WORKSPACE ENGINE ==================== */
  function genSessionId(){
    return "s_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
  }

  function hasAnyDocs(d){
    return !!(d && (d.clarify || d.prd || d.roadmap || d.tasks));
  }

  function isSessionEmpty(s){
    if(!s) return true;
    return !String(s.idea || "").trim()
      && !String(s.projectName || "").trim()
      && !hasAnyDocs(s.docs)
      && !s.lastConnectMeta;
  }

  function deriveSessionTitle(s){
    const d = (s && s.docs) || {};
    const t = (d.prd && d.prd.project_name)
      || (d.clarify && d.clarify.project_name)
      || (s && String(s.projectName || "").trim())
      || (s && String(s.idea || "").trim().replace(/\s+/g, " ").slice(0, 38));
    return t || "Sesi baru";
  }

  function readSessionsStore(){
    try{
      const arr = JSON.parse(localStorage.getItem(SESSIONS_KEY) || "[]");
      return Array.isArray(arr) ? arr.filter(x=>x && typeof x.id === "string") : [];
    }catch(e){ return []; }
  }

  function writeSessionsStore(){
    try{
      localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions.slice(0, 30)));
      if(state.sessionId) localStorage.setItem(ACTIVE_SESSION_KEY, state.sessionId);
    }catch(e){}
  }

  async function saveSessionIdbHandle(sid, rec){
    if(!sid) return;
    try{
      const db = await bukaIdb();
      await new Promise((res, rej)=>{
        const tx = db.transaction("data", "readwrite");
        if(rec) tx.objectStore("data").put(rec, "sess:" + sid);
        else tx.objectStore("data").delete("sess:" + sid);
        tx.oncomplete = ()=>{ db.close(); res(true); };
        tx.onerror = ()=>{ db.close(); rej(tx.error); };
      });
    }catch(e){}
  }

  async function loadSessionIdbHandle(sid){
    if(!sid) return null;
    try{
      const db = await bukaIdb();
      return await new Promise((res)=>{
        const tx = db.transaction("data", "readonly");
        const q = tx.objectStore("data").get("sess:" + sid);
        q.onsuccess = ()=>res(q.result || null);
        q.onerror = ()=>res(null);
        tx.oncomplete = ()=>db.close();
      });
    }catch(e){ return null; }
  }

  function captureCurrentSession(existing){
    const cfg = readCfg();
    const docs = {
      clarify: state.docs.clarify || undefined,
      prd: state.docs.prd || undefined,
      roadmap: state.docs.roadmap || undefined,
      tasks: state.docs.tasks || undefined
    };
    const now = new Date().toISOString();
    const snap = {
      id: state.sessionId || (existing && existing.id) || genSessionId(),
      createdAt: (existing && existing.createdAt) || now,
      updatedAt: now,
      idea: cfg.idea || "",
      projectName: cfg.projectName || "",
      audience: cfg.audience || "",
      constraints: cfg.constraints || "",
      language: cfg.language || "Bahasa Indonesia",
      targetAgent: cfg.targetAgent || "Claude Code",
      starter: cfg.starter || "",
      docs,
      issues: Array.isArray(state.issues) ? state.issues.slice() : [],
      autoFixes: Array.isArray(state.autoFixes) ? state.autoFixes.slice() : [],
      auditNote: state.auditNote || null,
      savedAt: state.savedAt || null,
      ideaFp: state.ideaFp || null,
      genBy: state.genBy || null,
      pkg: state.pkg || "",
      pkgConn: state.pkgConn || "workbuddy",
      githubRepo: state.githubRepo || "",
      githubBranch: state.githubBranch || "main",
      lastConnectMeta: state.lastConnect
        ? { path: state.lastConnect.path || "", conn: state.lastConnect.conn || "workbuddy", fingerprint: state.lastConnect.fingerprint || "", at: state.lastConnect.at || "" }
        : null,
      progres: state.progres || null,
      progresAt: state.progresAt || null,
      gates: gates()
    };
    snap.title = deriveSessionTitle(snap);
    return snap;
  }

  function syncCurrentSession(touchOrder){
    if(suppressSessionSync) return;
    if(!state.sessionId) state.sessionId = genSessionId();
    const idx = sessions.findIndex(s=>s.id === state.sessionId);
    const prev = idx >= 0 ? sessions[idx] : null;
    const snap = captureCurrentSession(prev);
    if(idx >= 0){
      if(touchOrder){
        sessions.splice(idx, 1);
        sessions.unshift(snap);
      } else {
        sessions[idx] = snap;
      }
    } else {
      sessions.unshift(snap);
    }
    writeSessionsStore();
    renderSessionList();
  }

  function syncSessionConnect(){
    if(state.sessionId && state.lastConnect){
      saveSessionIdbHandle(state.sessionId, state.lastConnect);
    }
    syncCurrentSession(false);
  }

  function renderSessionList(){
    const box = el("sessionList");
    if(!box) return;
    if(el("sideSessionCount")) el("sideSessionCount").textContent = String(sessions.length);
    if(!sessions.length){
      box.innerHTML = '<div class="sess-empty">Belum ada sesi tersimpan. Tulis ide untuk memulai proyek pertama.</div>';
      return;
    }
    const running = !!(el("runAll") && el("runAll").disabled);
    const icX = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
    box.innerHTML = sessions.map(s=>{
      const isActive = s.id === state.sessionId;
      const ts = planTaskList(s.docs || {});
      const hasDocs = hasAnyDocs(s.docs);
      const st = isActive && running ? "run"
        : (hasDocs && ts.length ? ((s.issues && s.issues.length) ? "warn" : "ready") : "draft");
      const meta = ts.length ? (ts.length + "t") : (hasDocs ? "plan" : "draft");
      const title = deriveSessionTitle(s);
      return '<div class="sess-row' + (isActive ? ' active' : '') + '" role="listitem" data-sess-id="' + esc(s.id) + '">'
        + '<button type="button" class="sess-main" data-sess-open="' + esc(s.id) + '" title="' + esc(title) + '">'
        + '<span class="sess-dot" data-state="' + st + '" aria-hidden="true"></span>'
        + '<span class="sess-title">' + esc(title) + '</span>'
        + '<span class="sess-meta">' + esc(meta) + '</span>'
        + '</button>'
        + '<button type="button" class="sess-del" data-sess-del="' + esc(s.id) + '" title="Hapus sesi" aria-label="Hapus sesi ' + esc(title) + '">' + icX + '</button>'
        + '</div>';
    }).join("");
  }

  function stopAutoProgres(){
    if(autoProgresTimer){ clearInterval(autoProgresTimer); autoProgresTimer = null; }
    state.autoProgres = false;
  }

  function toggleAutoProgres(){
    if(state.autoProgres){
      stopAutoProgres();
      draw("runner");
      showToast("Auto-refresh Monitor dimatikan");
      return;
    }
    if(!state.lastConnect || !state.lastConnect.handle){
      showToast("Hubungkan folder proyek di Connect terlebih dahulu");
      return;
    }
    state.autoProgres = true;
    bacaProgres();
    autoProgresTimer = setInterval(()=>{
      if(!state.autoProgres || document.hidden) return;
      if(document.body.dataset.stage !== "dashboard" || state._lastView !== "runner" || state._runnerFocus !== "monitor") return;
      if(!state.lastConnect || !state.lastConnect.handle){ stopAutoProgres(); return; }
      bacaProgres();
    }, 5000);
    draw("runner");
    showToast("Auto-refresh Monitor aktif (tiap 5 dtk)");
  }

  function applySessionToWorkspace(snap){
    suppressSessionSync = true;
    try{
      stopAutoProgres();
      state.sessionId = snap.id;
      el("idea").value = snap.idea || "";
      el("projectName").value = snap.projectName || "";
      el("audience").value = snap.audience || "";
      el("constraints").value = snap.constraints || "";
      if(snap.language) el("language").value = snap.language;
      if(snap.targetAgent) el("targetAgent").value = snap.targetAgent;
      el("starterPilih").value = snap.starter || "";

      state.docs = {};
      if(snap.docs){
        if(snap.docs.clarify) state.docs.clarify = snap.docs.clarify;
        if(snap.docs.prd) state.docs.prd = snap.docs.prd;
        if(snap.docs.roadmap) state.docs.roadmap = snap.docs.roadmap;
        if(snap.docs.tasks) state.docs.tasks = snap.docs.tasks;
      }
      state.issues = hasAnyDocs(state.docs) ? collectPlanIssues(state.docs, starterAktif(readCfg())) : [];
      if(hasAnyDocs(state.docs)) state.docs.issues = state.issues;
      state.autoFixes = Array.isArray(snap.autoFixes) ? snap.autoFixes.slice() : [];
      state.auditNote = snap.auditNote || null;
      state.savedAt = snap.savedAt || null;
      state.ideaFp = snap.ideaFp || null;
      state.genBy = snap.genBy || null;
      state.cost = [];
      if(el("costStat")) el("costStat").textContent = "";

      state.connect = null;
      state.lastConnect = null;
      state.progres = snap.progres || null;
      state.progresAt = snap.progresAt || null;
      state.progresError = null;
      state.runnerNote = null;
      state.pkg = snap.pkg || "";
      state.pkgConn = snap.pkgConn || "workbuddy";
      state.githubRepo = snap.githubRepo || "";
      state.githubBranch = snap.githubBranch || "main";
      if(snap.gates && snap.gates.agent && snap.gates.limits && Array.isArray(snap.gates.hard) && Array.isArray(snap.gates.reviews)){
        const gCopy = JSON.parse(JSON.stringify(snap.gates));
        gCopy.limits = Object.assign(defaultGates("agy").limits, gCopy.limits);
        state.gates = gCopy;
      } else {
        state.gates = defaultGates(workerPresetGuess());
      }

      if(hasAnyDocs(state.docs)){
        localStorage.setItem(STATE_NAME, JSON.stringify(Object.assign({}, state.docs, {
          issues: state.issues, savedAt: state.savedAt, done: doneStages(),
          ideaFp: state.ideaFp, genBy: state.genBy || null,
          autoFixes: state.autoFixes || [], auditNote: state.auditNote || null
        })));
      } else {
        localStorage.removeItem(STATE_NAME);
      }
      saveGates();
      savePkgDir(state.pkg);
      persist();
      writeSessionsStore();
    }finally{
      suppressSessionSync = false;
    }

    refreshRail();
    updateSavedLabel();
    renderSessionList();
    syncDashboard();

    const targetId = snap.id;
    loadSessionIdbHandle(targetId).then((rec)=>{
      if(state.sessionId !== targetId) return;
      if(rec && rec.handle && rec.path){
        state.lastConnect = rec;
        syncDashboard();
        if(state._lastView === "runner") draw("runner");
      }
    }).catch(()=>{});
  }

  function createNewSession(silentToast){
    if(el("runAll") && el("runAll").disabled){
      showToast("Tunggu pipeline selesai atau klik Stop sebelum membuat sesi baru.");
      return;
    }
    syncCurrentSession(false);
    const cur = sessions.find(s=>s.id === state.sessionId);
    if(cur && isSessionEmpty(cur)){
      enterLanding();
      if(el("idea")) el("idea").focus();
      return;
    }
    const fresh = {
      id: genSessionId(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      title: "Sesi baru",
      idea: "", projectName: "", audience: "", constraints: "",
      language: el("language") ? el("language").value : "Bahasa Indonesia",
      targetAgent: el("targetAgent") ? el("targetAgent").value : "Claude Code",
      starter: "",
      docs: {}, issues: [], autoFixes: [], auditNote: null,
      savedAt: null, ideaFp: null, genBy: null,
      pkg: "", pkgConn: "workbuddy", githubRepo: "", githubBranch: "main",
      lastConnectMeta: null, progres: null, progresAt: null,
      gates: defaultGates(workerPresetGuess())
    };
    sessions.unshift(fresh);
    applySessionToWorkspace(fresh);
    enterLanding();
    if(el("idea")) el("idea").focus();
    if(!silentToast) showToast("Sesi baru siap · proyek sebelumnya tersimpan di sidebar");
  }

  function switchSession(id){
    if(el("runAll") && el("runAll").disabled){
      showToast("Tunggu pipeline selesai atau klik Stop sebelum berpindah sesi.");
      return;
    }
    const target = sessions.find(s=>s.id === id);
    if(!target) return;
    if(id === state.sessionId){
      if(doneStages().length){
        enterDashboard(true);
        const curTab = el("tabs") && el("tabs").querySelector(".tab.on");
        const v = curTab && ["clarify","prd","roadmap","tasks","issues"].includes(curTab.dataset.view)
          ? curTab.dataset.view : (doneStages().slice(-1)[0] || "clarify");
        showView(v);
      } else {
        enterLanding();
      }
      if(isNarrow()) setSideCollapsed(true);
      return;
    }
    syncCurrentSession(false);
    const prevIdx = sessions.findIndex(s=>s.id === state.sessionId);
    if(prevIdx >= 0 && isSessionEmpty(sessions[prevIdx])){
      sessions.splice(prevIdx, 1);
    }
    const freshTarget = sessions.find(s=>s.id === id);
    if(!freshTarget) return;
    applySessionToWorkspace(freshTarget);
    if(doneStages().length){
      enterDashboard(true);
      showView(hasStage("tasks") ? "tasks" : doneStages().slice(-1)[0]);
    } else {
      enterLanding();
    }
    if(isNarrow()) setSideCollapsed(true);
  }

  function deleteSession(id){
    if(el("runAll") && el("runAll").disabled){
      showToast("Tunggu pipeline selesai atau klik Stop sebelum menghapus sesi.");
      return;
    }
    const idx = sessions.findIndex(s=>s.id === id);
    if(idx < 0) return;
    const title = deriveSessionTitle(sessions[idx]);
    if(!confirm('Hapus sesi "' + title + '" beserta seluruh dokumen dan pengaturannya?')) return;
    const wasActive = id === state.sessionId;
    sessions.splice(idx, 1);
    saveSessionIdbHandle(id, null);
    if(wasActive){
      if(sessions.length){
        applySessionToWorkspace(sessions[0]);
        if(doneStages().length){
          enterDashboard(true);
          showView(hasStage("tasks") ? "tasks" : doneStages().slice(-1)[0]);
        } else {
          enterLanding();
        }
      } else {
        state.sessionId = null;
        createNewSession(true);
      }
    } else {
      writeSessionsStore();
      renderSessionList();
    }
    showToast("Sesi dihapus");
  }

  function restoreActiveSessionConnect(legacyRec){
    const sid = state.sessionId;
    const active = sessions.find(s=>s.id === sid);
    loadSessionIdbHandle(sid).then((sessRec)=>{
      if(state.sessionId !== sid) return;
      const chosen = (sessRec && sessRec.handle && sessRec.path)
        ? sessRec
        : ((legacyRec && legacyRec.handle && legacyRec.path && (!active || !active.lastConnectMeta ? sessions.length <= 1 : active.lastConnectMeta.path === legacyRec.path)) ? legacyRec : null);
      if(chosen){
        state.lastConnect = chosen;
        syncDashboard();
        if(el("tabs").querySelector(".tab.on") && el("tabs").querySelector(".tab.on").dataset.view === "runner") draw("runner");
      }
    }).catch(()=>{});
  }

  function initSessions(){
    sessions = readSessionsStore();
    const savedActive = localStorage.getItem(ACTIVE_SESSION_KEY) || "";
    if(!sessions.length){
      state.sessionId = genSessionId();
      const first = captureCurrentSession(null);
      sessions = [first];
      writeSessionsStore();
    } else {
      const match = sessions.find(s=>s.id === savedActive) || sessions[0];
      state.sessionId = match.id;
      if(!hasAnyDocs(state.docs) && hasAnyDocs(match.docs)){
        applySessionToWorkspace(match);
      } else {
        syncCurrentSession(false);
      }
    }
    renderSessionList();
  }

  function mountBriefFields(targetId){
    const group = el("briefFieldsGroup");
    const target = el(targetId);
    if(group && target && group.parentElement !== target) target.appendChild(group);
  }

  function setSideCollapsed(collapsed){
    const sh = el("shell");
    if(!sh) return;
    if(isNarrow()){
      sh.classList.toggle("mobile-side-open", !collapsed);
      if(el("sideBackdrop")) el("sideBackdrop").hidden = collapsed;
    } else {
      sh.classList.toggle("side-collapsed", collapsed);
      sh.classList.remove("mobile-side-open");
      if(el("sideBackdrop")) el("sideBackdrop").hidden = true;
    }
  }

  function setNavActive(navKey){
    document.querySelectorAll(".nav-item[data-nav]").forEach(btn=>{
      btn.classList.toggle("active", btn.dataset.nav === navKey);
    });
  }

  function syncStageAtmosphere(){
    const st = el("stage");
    if(!st) return;
    const running = !!(el("runAll") && el("runAll").disabled);
    if(document.body.dataset.stage === "landing") st.dataset.viewMode = "home";
    else st.dataset.viewMode = running ? "generating" : "workspace";
  }

  function enterLanding(){
    closeAllPopovers();
    document.body.dataset.stage = "landing";
    if(el("stageLanding")) el("stageLanding").hidden = false;
    if(el("stageDashboard")) el("stageDashboard").hidden = true;
    mountBriefFields("landingOptionsSlot");
    setNavActive("home");
    syncStageAtmosphere();
    syncStatus();
    if(isNarrow()) setSideCollapsed(true);
    if(el("viewHost")) el("viewHost").scrollTop = 0;
  }

  function enterDashboard(silent){
    const wasDash = document.body.dataset.stage === "dashboard";
    document.body.dataset.stage = "dashboard";
    if(el("stageLanding")) el("stageLanding").hidden = true;
    if(el("stageDashboard")) el("stageDashboard").hidden = false;
    syncStageAtmosphere();
    syncDashboard();
    if(isNarrow()) setSideCollapsed(true);
    if(!silent && !wasDash && el("out")) el("out").focus({ preventScroll:true });
  }

  function syncView(view){
    if(document.body.dataset.stage !== "dashboard") return;
    const kicker = el("wsKicker");
    const toolbar = el("studioToolbar");
    const isRunner = view === "runner";
    const rf = state._runnerFocus || "all";
    if(isRunner){
      const map = {
        connect: { nav:"connect", kicker:"Connect Hub" },
        monitor: { nav:"monitor", kicker:"Execution Monitor" },
        cli:     { nav:"runner",  kicker:"Gates & Prompts" },
        all:     { nav:"runner",  kicker:"Connect, Monitor & Gates" }
      };
      const cur = map[rf] || map.all;
      setNavActive(cur.nav);
      if(kicker) kicker.textContent = cur.kicker;
      if(toolbar) toolbar.hidden = rf !== "all";
    } else if(view === "panduan"){
      setNavActive("");
      if(kicker) kicker.textContent = "Panduan PlanForge";
      if(toolbar) toolbar.hidden = true;
    } else {
      setNavActive("studio");
      if(kicker) kicker.textContent = view === "raw" ? "Raw JSON Inspector" : "Plan Studio";
      if(toolbar) toolbar.hidden = false;
    }
    syncStatus();
    syncStageAtmosphere();
  }

  function openRunnerSection(focus){
    state._runnerFocus = focus;
    enterDashboard(true);
    showView("runner");
    if(el("viewHost")) el("viewHost").scrollTop = 0;
  }

  function getByokSummary(){
    const cfg = readCfg();
    const prof = PROFILES[cfg.provider] || PROFILES.openrouter;
    const provLabel = prof.label || cfg.provider;
    const needsKey = cfg.provider !== "demo" && !!prof.needsKey;
    const hasKey = !!cfg.apiKey;
    const missingModels = STAGE_KEYS.filter(s=>!(cfg.stageModels && cfg.stageModels[s]));
    const modelCount = STAGE_KEYS.length - missingModels.length;
    const badUrl = cfg.provider !== "demo" && !/^https?:\/\/|^http:\/\/localhost/.test(cfg.baseUrl);
    const keyTestedOk = !needsKey || state.keyStatus === "verified" || (state.modelCatalog.length > 0 && state.keyStatus !== "invalid");

    if(cfg.provider === "demo"){
      return { state:"ready", short:"Demo offline", detail:"Mode demo aktif (tanpa API key)", needsKey, hasKey, keyTestedOk:true, badUrl:false, missingModels:[] };
    }
    if(cfg.provider === "ollama"){
      return {
        state: badUrl || missingModels.length ? "warn" : "ready",
        short: missingModels.length ? "Ollama · " + modelCount + "/5 model" : "Ollama lokal siap",
        detail: "Ollama lokal · " + modelCount + "/5 tahap terisi",
        needsKey:false, hasKey:true, keyTestedOk:true, badUrl, missingModels
      };
    }
    if(!hasKey){
      return { state:"missing", short:"BYOK belum diatur", detail:"API key belum diisi", needsKey, hasKey, keyTestedOk:false, badUrl, missingModels };
    }
    if(state.keyStatus === "checking"){
      return { state:"warn", short:"Memvalidasi key...", detail:"Sedang memvalidasi API key", needsKey, hasKey, keyTestedOk:false, badUrl, missingModels };
    }
    if(state.keyStatus === "invalid"){
      return { state:"error", short:"Key tidak valid", detail:state.keyError || "Validasi key gagal", needsKey, hasKey, keyTestedOk:false, badUrl, missingModels };
    }
    if(!keyTestedOk){
      return { state:"warn", short: provLabel + " perlu dites", detail:"Klik Test Key atau Test Model untuk validasi", needsKey, hasKey, keyTestedOk:false, badUrl, missingModels };
    }
    if(missingModels.length){
      return { state:"warn", short:"Model " + modelCount + "/5 tahap", detail:"Belum dipilih: " + missingModels.join(", "), needsKey, hasKey, keyTestedOk, badUrl, missingModels };
    }
    return {
      state:"ready",
      short: provLabel + " · " + modelCount + "/5 model",
      detail: provLabel + " tervalidasi · effort " + String(state.reasoningEffort || "balance").toUpperCase(),
      needsKey, hasKey, keyTestedOk:true, badUrl, missingModels
    };
  }

  function syncComposerControls(){
    const cfg = readCfg();
    const idea = el("idea");
    if(idea){
      idea.style.height = "auto";
      idea.style.height = Math.min(185, Math.max(62, idea.scrollHeight)) + "px";
      if(el("runAll")) el("runAll").classList.toggle("ready", idea.value.trim().length > 0);
    }
    const starterVal = cfg.starter || "";
    if(el("landingStarterLabel")){
      el("landingStarterLabel").textContent = starterVal === "nextjs-fullstack" ? "Next.js Full-Stack" : "Auto stack";
    }
    document.querySelectorAll("[data-starter-opt]").forEach(opt=>{
      opt.classList.toggle("selected", opt.dataset.starterOpt === starterVal);
    });
    const isDemo = cfg.provider === "demo";
    if(!isDemo) lastProvider = cfg.provider || "openrouter";
    document.querySelectorAll("[data-mode-toggle]").forEach(btn=>{
      btn.classList.toggle("active", (btn.dataset.modeToggle === "demo") === isDemo);
    });
    const prof = PROFILES[cfg.provider] || PROFILES.openrouter;
    if(el("apiKey") && prof.placeholder) el("apiKey").placeholder = prof.placeholder;
  }

  function showIdeaError(msg){
    const err = el("ideaError");
    if(err){ err.textContent = msg; err.hidden = false; }
    if(document.body.dataset.stage !== "landing") enterLanding();
    if(el("idea")) el("idea").focus();
  }

  function clearIdeaError(){
    const err = el("ideaError");
    if(err){ err.textContent = ""; err.hidden = true; }
  }

  function syncStatus(){
    const sum = getByokSummary();
    const cfg = readCfg();
    const running = !!(el("runAll") && el("runAll").disabled);
    const models = currentModels();

    if(el("byokLandingDot")) el("byokLandingDot").dataset.state = sum.state;
    if(el("btnByokLanding")) el("btnByokLanding").title = "Atur BYOK & Model (" + sum.short + ")";
    if(el("byokModalDot")) el("byokModalDot").dataset.state = sum.state;
    if(el("byokModalFootStat")) el("byokModalFootStat").textContent = sum.detail;

    if(el("byokSideDot")) el("byokSideDot").dataset.state = sum.state;
    if(el("byokSideTitle")){
      const prof = PROFILES[cfg.provider] || PROFILES.openrouter;
      el("byokSideTitle").textContent = cfg.provider === "demo"
        ? "Demo"
        : (sum.state === "ready" ? String(prof.label || cfg.provider).split(" ")[0] : "Atur");
    }

    const done = doneStages();
    const ts = planTaskList(state.docs || {});
    const doneTasks = ts.filter(t=>(normStatus(t.status) || "belum mulai") === "selesai").length;
    if(el("navTaskBadge")) el("navTaskBadge").textContent = ts.length ? ts.length + " task" : "0 task";
    if(el("navConnBadge")){
      const connKey = state.lastConnect && state.lastConnect.conn;
      const adLabel = connKey && AGENT_ADAPTERS[connKey] ? String(AGENT_ADAPTERS[connKey].label || "IDE").split(" ")[0] : "";
      el("navConnBadge").textContent = state.lastConnect ? (adLabel || "Aktif") : "IDE";
    }
    if(el("navMonBadge")){
      if(state.progres) el("navMonBadge").textContent = state.progres.done + "/" + state.progres.total;
      else el("navMonBadge").textContent = ts.length ? doneTasks + "/" + ts.length : "-";
    }

    // Live Animated Build Banner (#genBuildBanner)
    const banner = el("genBuildBanner");
    if(banner){
      banner.hidden = !running;
      if(running){
        const railEl = el("rail");
        const railDone = railEl ? railEl.querySelectorAll(".stage.done").length : done.length;
        const runStageEl = railEl && railEl.querySelector(".stage.run");
        const runName = runStageEl && runStageEl.querySelector("b") ? runStageEl.querySelector("b").textContent : "";
        const runSpan = runStageEl && runStageEl.querySelector("span") ? runStageEl.querySelector("span").textContent : "";
        if(el("genBannerTitle")){
          el("genBannerTitle").textContent = runName
            ? "Sedang membangun: " + runName + (runSpan ? " · " + runSpan : "")
            : "Sedang membangun rencana proyek...";
        }
        if(el("genBannerMeta")){
          el("genBannerMeta").textContent = Math.min(5, railDone + (runStageEl ? 1 : 0)) + "/5 tahap";
        }
        if(el("genProgressFill")){
          const pct = Math.min(96, Math.max(12, Math.round(((railDone + (runStageEl ? 0.55 : 0)) / 5) * 100)));
          el("genProgressFill").style.width = pct + "%";
        }
      }
    }

    // Smart Contextual Plan Studio Header CTA
    const isStudioView = document.body.dataset.stage === "dashboard"
      && state._lastView !== "runner" && state._lastView !== "panduan";
    const planComplete = done.length === 4 && ts.length > 0;
    if(el("stop")) el("stop").hidden = !running;
    if(el("dashRunBtn")){
      el("dashRunBtn").disabled = running;
      el("dashRunBtn").hidden = running || !isStudioView || planComplete;
    }
    if(el("dashRunBtnLabel")){
      el("dashRunBtnLabel").textContent = done.length > 0 ? "Lanjutkan" : "Jalankan";
    }
    if(el("btnStudioToConnect")){
      el("btnStudioToConnect").hidden = running || !isStudioView || !planComplete;
    }
    if(el("btnMenuRestore")){
      el("btnMenuRestore").disabled = !readHistory().length;
    }

    if(el("btnResumeDash")){
      el("btnResumeDash").hidden = done.length === 0;
      if(done.length){
        const title = (state.docs.prd && state.docs.prd.project_name)
          || (state.docs.clarify && state.docs.clarify.project_name)
          || cfg.projectName || "Rencana tersimpan";
        if(el("landingResumeTitle")) el("landingResumeTitle").textContent = "Lanjutkan: " + title;
        if(el("landingResumeMeta")) el("landingResumeMeta").textContent = ts.length ? "· " + ts.length + " task" : "· " + done.length + "/4 dok";
      }
    }

    renderSessionList();
    syncStageControls();
    syncComposerControls();
    syncStageAtmosphere();
  }

  function stageForView(v){
    const map = { clarify:"clarify", prd:"prd", roadmap:"roadmap", tasks:"tasks", issues:"audit" };
    return map[v] || null;
  }

  function syncStageControls(){
    const grp = el("stageCtrlGroup");
    if(!grp) return;
    const view = state._lastView || (el("tabs") && el("tabs").querySelector(".tab.on") && el("tabs").querySelector(".tab.on").dataset.view) || "clarify";
    const stKey = stageForView(view);
    const inStudio = document.body.dataset.stage === "dashboard" && !!stKey;
    grp.hidden = !inStudio;
    if(!inStudio) return;
    const cfg = readCfg();
    const models = currentModels();
    const modelId = cfg.provider === "demo" ? "demo-offline" : (models[stKey] || "");
    const running = !!(el("runAll") && el("runAll").disabled);
    if(el("tabModelLogo")){
      el("tabModelLogo").innerHTML = cfg.provider === "demo"
        ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><polygon points="6 3 20 12 6 21 6 3"/></svg>'
        : getVendorLogoSvg(modelId);
    }
    if(el("tabModelName")){
      el("tabModelName").textContent = cfg.provider === "demo"
        ? "Demo Offline"
        : (modelId ? formatModelName(modelId) : "Pilih model");
    }
    if(el("btnTabModel")){
      el("btnTabModel").dataset.stage = stKey;
      el("btnTabModel").title = "Ganti model AI untuk tahap " + stKey + (modelId ? " (" + modelId + ")" : "");
    }
    if(el("btnTabRegen")){
      el("btnTabRegen").dataset.stage = stKey;
      el("btnTabRegen").disabled = running || (stKey === "audit" && (!state.docs.prd || !state.issues.length));
    }
    if(el("btnTabRegenLabel")){
      el("btnTabRegenLabel").textContent = stKey === "audit"
        ? "Tambal AI"
        : (hasStage(stKey) ? "Buat ulang" : "Jalankan");
    }
  }

  function openByokForStage(stageKey){
    const valid = STAGE_KEYS.includes(stageKey) ? stageKey : "clarify";
    state.pickerStage = valid;
    openByokModal("modelSearch");
    openPicker(valid);
  }

  function regenerateStage(stageKey, forceCurrent){
    if(el("runAll") && el("runAll").disabled){
      showToast("Pipeline sedang berjalan. Klik Stop dulu jika ingin mengulang.");
      return;
    }
    const valid = STAGE_KEYS.includes(stageKey) ? stageKey : (stageForView(state._lastView) || "clarify");
    if(valid === "audit"){
      tambalNow(null);
      return;
    }
    const idx = MAIN_STAGES.indexOf(valid);
    if(forceCurrent && idx >= 0 && hasStage(valid)){
      const drop = MAIN_STAGES.slice(idx).filter(hasStage);
      if(drop.length){
        pushHistory("sebelum buat ulang " + valid);
        for(const s of drop) delete state.docs[s];
        state.issues = collectPlanIssues(state.docs, starterAktif(readCfg()));
        state.docs.issues = state.issues;
        state.autoFixes = [];
        state.auditNote = null;
        saveDocs();
        refreshRail();
      }
    }
    if(el("reuse") && !el("reuse").checked) el("reuse").checked = true;
    handleGenerateClick(false);
  }

  function renderSideDetails(){
    const cfg = readCfg();
    const models = currentModels();
    const routeBox = el("sideModelRouting");
    if(routeBox){
      const labels = {clarify:"Clarify", prd:"PRD", roadmap:"Roadmap", tasks:"Tasks", audit:"Audit"};
      routeBox.innerHTML = STAGE_KEYS.map(s=>{
        const m = cfg.provider === "demo" ? "demo-offline" : (models[s] || "belum dipilih");
        return '<div class="side-model-row"><span class="side-model-stage">' + esc(labels[s] || s) + '</span><span class="side-model-id" title="' + esc(m) + '">' + esc(formatModelName(m)) + '</span></div>';
      }).join("");
    }
    if(el("sideIdeaExcerpt")){
      el("sideIdeaExcerpt").textContent = cfg.idea.trim() || "Belum ada deskripsi ide. Klik Edit ide untuk menulis prompt proyek.";
    }
  }

  function syncDashboard(){
    const cfg = readCfg();
    const title = (state.docs.prd && state.docs.prd.project_name)
      || (state.docs.clarify && state.docs.clarify.project_name)
      || cfg.projectName || "Proyek baru";
    const summary = (state.docs.clarify && state.docs.clarify.one_liner)
      || (state.docs.prd && state.docs.prd.one_liner)
      || cfg.idea.trim()
      || "Belum ada ide aktif";
    if(el("dashProjectTitle")) el("dashProjectTitle").textContent = title;
    if(el("dashIdeaSummary")) el("dashIdeaSummary").textContent = summary;
    syncStatus();
    renderSideDetails();
  }

  function openByokModal(focusId){
    closeAllPopovers();
    lastTrigger = document.activeElement;
    const modal = el("byokModal");
    if(!modal) return;
    modal.hidden = false;
    if(!state.pickerStage) state.pickerStage = "clarify";
    if(el("picker")) el("picker").hidden = false;
    renderStageModelInputs();
    renderModelList();
    syncEffortBar();
    syncStatus();
    const target = (focusId && el(focusId)) || (!el("apiKey").disabled && !el("apiKey").value.trim() ? el("apiKey") : el("modelSearch"));
    if(target && typeof target.focus === "function") setTimeout(()=>target.focus(), 20);
  }

  function closeByokModal(){
    const modal = el("byokModal");
    if(!modal || modal.hidden) return;
    modal.hidden = true;
    syncDashboard();
    if(lastTrigger && typeof lastTrigger.focus === "function") lastTrigger.focus();
  }

  function openDetailsModal(){
    closeAllPopovers();
    lastTrigger = document.activeElement;
    mountBriefFields("sideDetailSlot");
    renderSideDetails();
    if(el("detailsModal")) el("detailsModal").hidden = false;
  }

  function closeDetailsModal(){
    const modal = el("detailsModal");
    if(!modal || modal.hidden) return;
    modal.hidden = true;
    if(document.body.dataset.stage === "landing") mountBriefFields("landingOptionsSlot");
    if(lastTrigger && typeof lastTrigger.focus === "function") lastTrigger.focus();
  }

  function openValidation(info){
    closeAllPopovers();
    lastTrigger = document.activeElement;
    const modal = el("validationModal");
    if(!modal) return;
    const cfg = readCfg();
    const items = [];
    if(info.badUrl) items.push({ label:"Base URL provider", stat:"Tidak valid", cls:"is-bad" });
    if(info.needsKey){
      items.push({ label:"API key (" + ((PROFILES[cfg.provider] && PROFILES[cfg.provider].label) || cfg.provider) + ")", stat: info.hasKey ? "Terisi" : "Belum diisi", cls: info.hasKey ? "is-ok" : "is-bad" });
      if(info.requireTest || info.keyStatus === "invalid"){
        const st = info.keyStatus === "invalid" ? "Gagal validasi" : (info.keyTestedOk ? "Tervalidasi" : "Belum dites");
        items.push({ label:"Validasi Test Key / Model", stat:st, cls: info.keyTestedOk ? "is-ok" : (info.keyStatus === "invalid" ? "is-bad" : "is-warn") });
      }
    }
    const missing = info.missingModels || [];
    items.push({
      label:"Model untuk 5 tahap",
      stat: missing.length ? (5 - missing.length) + "/5 terpilih" : "5/5 siap",
      cls: missing.length ? "is-bad" : "is-ok"
    });
    if(el("valModalList")){
      el("valModalList").innerHTML = items.map(it=>'<li class="val-item"><span>' + esc(it.label) + '</span><span class="val-item-stat ' + it.cls + '">' + esc(it.stat) + '</span></li>').join("");
    }
    if(el("valModalDesc")){
      el("valModalDesc").textContent = !info.hasKey && info.needsKey
        ? "API key belum diisi. Buka BYOK Studio untuk memasukkan key, jalankan Test Key, lalu pilih model untuk setiap tahap."
        : info.keyStatus === "invalid"
          ? "Validasi API key gagal (" + (state.keyError || "cek key") + "). Perbaiki key lalu jalankan Test Key di BYOK Studio."
          : !info.keyTestedOk && info.needsKey
            ? "API key belum divalidasi dengan tombol Test Key & Muat Model atau Test Model."
            : missing.length
              ? "Model untuk tahap " + missing.join(", ") + " belum dipilih."
              : "Periksa konfigurasi BYOK dan base URL sebelum menjalankan generate.";
    }
    modal.hidden = false;
    if(el("valOpenByok")) setTimeout(()=>el("valOpenByok").focus(), 20);
  }

  function closeValidation(){
    const modal = el("validationModal");
    if(!modal || modal.hidden) return;
    modal.hidden = true;
    if(lastTrigger && typeof lastTrigger.focus === "function") lastTrigger.focus();
  }

  function handleGenerateClick(force){
    closeAllPopovers();
    const cfg = readCfg();
    if(!cfg.idea.trim()){
      showIdeaError("Tulis deskripsi ide proyek terlebih dahulu sebelum menjalankan generate.");
      return;
    }
    clearIdeaError();
    const sum = getByokSummary();
    if(cfg.provider !== "demo" && (sum.badUrl || (sum.needsKey && (!sum.hasKey || !sum.keyTestedOk)) || sum.missingModels.length)){
      openValidation({
        needsKey: sum.needsKey, hasKey: sum.hasKey, keyStatus: state.keyStatus,
        keyTestedOk: sum.keyTestedOk, badUrl: sum.badUrl, missingModels: sum.missingModels, requireTest: true
      });
      return;
    }
    runAll(!!force);
  }

  /* ==================== COMMAND PALETTE (Ctrl+K) ==================== */
  function buildCmdItems(){
    const base = [
      { label:"+ New Plan (Buat Sesi Proyek Baru)", tag:"Sesi", run:()=>createNewSession(false) },
      { label:"Plan Studio · Brief", tag:"Studio", run:()=>showView("clarify") },
      { label:"Plan Studio · PRD & Diagram", tag:"Studio", run:()=>showView("prd") },
      { label:"Plan Studio · Roadmap", tag:"Studio", run:()=>showView("roadmap") },
      { label:"Plan Studio · Tasks", tag:"Studio", run:()=>showView("tasks") },
      { label:"Plan Studio · Health / Cek Rencana", tag:"Studio", run:()=>showView("issues") },
      { label:"Connect Hub (IDE, MCP & Ekspor)", tag:"View", run:()=>openRunnerSection("connect") },
      { label:"Execution Monitor (Progres Folder)", tag:"View", run:()=>openRunnerSection("monitor") },
      { label:"Gates & Prompts (Watchlist & Hard Gates)", tag:"View", run:()=>openRunnerSection("cli") },
      { label:"Buka BYOK & Model Studio", tag:"Modal", run:()=>openByokModal() },
      { label:"Detail Brief & Riwayat Sesi", tag:"Modal", run:()=>openDetailsModal() },
      { label:"Buka Panduan Lengkap", tag:"Guide", run:()=>showView("panduan") }
    ];
    for(const s of sessions){
      const title = deriveSessionTitle(s);
      base.push({
        label: "Sesi: " + title + (s.id === state.sessionId ? " (aktif)" : ""),
        tag: "Sesi",
        run: ()=>switchSession(s.id)
      });
    }
    const ts = planTaskList(state.docs || {});
    for(const t of ts.slice(0, 40)){
      base.push({ label: (t.id || "Task") + " · " + (t.title || ""), tag:"Task", run:()=>showView("tasks") });
    }
    return base;
  }

  function renderCmdk(q){
    const listEl = el("cmdkList");
    if(!listEl) return;
    const query = String(q || "").toLowerCase().trim();
    const items = buildCmdItems().filter(it=>!query || it.label.toLowerCase().includes(query) || it.tag.toLowerCase().includes(query));
    listEl.innerHTML = items.map((it, i)=>'<button type="button" class="cmdk-item" data-cmd-i="' + i + '"><span>' + esc(it.label) + '</span><span class="cmdk-tag">' + esc(it.tag) + '</span></button>').join("")
      || '<div class="mstat" style="padding:12px;text-align:center">Tidak ada perintah yang cocok</div>';
    listEl.querySelectorAll("[data-cmd-i]").forEach((btn, i)=>{
      btn.onclick = ()=>{ closeCmdk(); items[i].run(); };
    });
  }

  function openCmdk(){
    closeAllPopovers();
    lastTrigger = document.activeElement;
    const m = el("cmdkModal");
    if(!m) return;
    m.hidden = false;
    if(el("cmdkInput")){ el("cmdkInput").value = ""; renderCmdk(""); setTimeout(()=>el("cmdkInput").focus(), 20); }
  }

  function closeCmdk(){
    const m = el("cmdkModal");
    if(!m || m.hidden) return;
    m.hidden = true;
    if(lastTrigger && typeof lastTrigger.focus === "function") lastTrigger.focus();
  }

  /* ==================== REAL-TIME INDONESIA (WIB) 2D ATMOSPHERE CANVAS ==================== */
  const canvas = el("atmoCanvas");
  const ctx = canvas && canvas.getContext ? canvas.getContext("2d") : null;
  const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const bayer4 = [[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]].map(r=>r.map(v=>(v+0.5)/16));
  const stars = Array.from({ length: 96 }, (_, i)=>({
    x: ((i * 73 + 19) % 100) / 100,
    y: ((i * 41 + 7) % 62) / 100,
    r: (i % 3 === 0 ? 1.4 : 0.8),
    ph: i * 0.7
  }));
  const boats = [
    { x:0.15, y:0.72, s:0.72, sp:0.0040, ph:0.2 },
    { x:0.24, y:0.78, s:0.90, sp:0.0054, ph:1.7 },
    { x:0.34, y:0.85, s:1.08, sp:0.0068, ph:3.1 }
  ];
  let cw = 0, ch = 0, sceneBlend = 0, startTs = performance.now(), lastDrawTs = 0, atmoDirty = true;

  function lerp(a, b, t){ return a + (b - a) * t; }
  function lerpRgb(a, b, t){ return [Math.round(lerp(a[0], b[0], t)), Math.round(lerp(a[1], b[1], t)), Math.round(lerp(a[2], b[2], t))]; }

  function resizeCanvas(){
    if(!canvas || !ctx || !canvas.parentElement) return;
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    cw = Math.max(320, Math.floor(rect.width || window.innerWidth || 1024));
    ch = Math.max(320, Math.floor(rect.height || window.innerHeight || 720));
    canvas.width = Math.floor(cw * dpr);
    canvas.height = Math.floor(ch * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    atmoDirty = true;
  }

  function drawSea(t, blend){
    if(!ctx) return;
    const horizon = Math.floor(ch * 0.66);
    const skyTop = lerpRgb([9,11,28], [26,10,22], blend);
    const skyBot = lerpRgb([17,22,54], [116,46,40], blend);
    const g = ctx.createLinearGradient(0, 0, 0, horizon);
    g.addColorStop(0, "rgb(" + skyTop.join(",") + ")");
    g.addColorStop(1, "rgb(" + skyBot.join(",") + ")");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cw, horizon);

    const starAlpha = 1 - blend * 0.65;
    if(starAlpha > 0.05){
      for(const s of stars){
        const tw = 0.45 + 0.55 * Math.sin(t * 1.1 + s.ph);
        ctx.fillStyle = "rgba(226,232,255," + (tw * 0.55 * starAlpha).toFixed(3) + ")";
        ctx.fillRect(s.x * cw, s.y * ch, s.r, s.r);
      }
    }

    const narrow = cw < 640;
    const orbX = cw * (narrow ? 0.84 : 0.87);
    const orbY = narrow ? lerp(ch * 0.14, ch * 0.19, blend) : lerp(ch * 0.37, ch * 0.54, blend);
    const orbR = Math.min(cw, ch) * (narrow ? 0.056 : 0.072);
    const cell = 6;
    const cloudCol = lerpRgb([145,160,240], [250,152,102], blend);
    ctx.fillStyle = "rgba(" + cloudCol.join(",") + ",0.25)";
    for(let y = Math.max(0, Math.floor((orbY - orbR * 3.4) / cell) * cell); y < horizon; y += cell){
      for(let x = Math.max(0, Math.floor((orbX - orbR * 4.0) / cell) * cell); x < cw; x += cell){
        const d = Math.hypot((x - orbX) / (orbR * 3.4), (y - orbY) / (orbR * 2.8));
        const wave = Math.sin(x * 0.015 + t * 0.25) * 0.14 + Math.cos(y * 0.025 - t * 0.18) * 0.10;
        const val = Math.max(0, (1 - d * 0.85) * 0.55 + wave);
        if(val > bayer4[((y / cell) | 0) & 3][((x / cell) | 0) & 3]){
          ctx.fillRect(x, y, cell - 1, cell - 1);
        }
      }
    }

    const og = ctx.createRadialGradient(orbX - orbR * 0.25, orbY - orbR * 0.25, orbR * 0.1, orbX, orbY, orbR);
    og.addColorStop(0, blend < 0.5 ? "#ffffff" : "#fff2d6");
    og.addColorStop(1, blend < 0.5 ? "#cfd6ff" : "#f7a16d");
    ctx.beginPath();
    ctx.arc(orbX, orbY, orbR, 0, Math.PI * 2);
    ctx.fillStyle = og;
    ctx.fill();

    const seaTop = lerpRgb([10,13,34], [32,14,24], blend);
    const seaBot = lerpRgb([7,9,20], [16,8,16], blend);
    const sg = ctx.createLinearGradient(0, horizon, 0, ch);
    sg.addColorStop(0, "rgb(" + seaTop.join(",") + ")");
    sg.addColorStop(1, "rgb(" + seaBot.join(",") + ")");
    ctx.fillStyle = sg;
    ctx.fillRect(0, horizon, cw, ch - horizon);

    const seaCol = lerpRgb([140,158,255], [248,158,108], blend);
    const shimCol = lerpRgb([238,242,255], [255,224,182], blend);
    const seaFill = "rgba(" + seaCol.join(",") + ",0.26)";
    const shimFill = "rgba(" + shimCol.join(",") + ",0.76)";
    for(let y = horizon; y < ch; y += 6){
      const depth = (y - horizon) / Math.max(1, ch - horizon);
      const rw = Math.sin(depth * 26 - t * 1.45);
      const barW = 5 + depth * 5;
      for(let x = 0; x < cw; x += 8){
        const inBeam = Math.max(0, 1 - Math.abs(x - orbX) / (orbR * (0.9 + depth * 1.9)));
        const bv = bayer4[((y / 6) | 0) & 3][((x / 8) | 0) & 3];
        if(inBeam > 0.15 && inBeam * 0.95 + Math.sin(t * 2.4 + y * 0.3) * 0.12 > bv){
          ctx.fillStyle = shimFill;
          ctx.fillRect(x, y, barW + 1, 2);
        } else {
          const rip = 0.28 + 0.22 * Math.sin(x * 0.022 + depth * 12 + t * 1.1) + 0.16 * rw;
          if(rip * (1 - depth * 0.3) > bv){
            ctx.fillStyle = seaFill;
            ctx.fillRect(x, y, barW, 2);
          }
        }
      }
    }

    for(const b of boats){
      const bx = ((b.x + t * b.sp) % 1.18 - 0.08) * cw;
      const by = horizon + (b.y - 0.66) * ch + Math.sin(t * 1.6 + b.ph) * 2.2;
      const sz = 11 * b.s;
      ctx.save();
      ctx.translate(bx, by);
      ctx.strokeStyle = "rgba(" + shimCol.join(",") + ",0.30)";
      ctx.setLineDash([3, 4]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(-sz * 0.9, sz * 0.15); ctx.lineTo(-sz * 4.5, sz * 0.15); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(" + shimCol.join(",") + ",0.16)";
      ctx.beginPath(); ctx.moveTo(0, sz * 0.35); ctx.lineTo(sz * 0.55, sz * 0.35); ctx.lineTo(0, sz * 1.25); ctx.closePath(); ctx.fill();
      ctx.fillStyle = blend < 0.5 ? "#eef1ff" : "#ffe8d6";
      ctx.beginPath(); ctx.moveTo(0, -sz * 1.35); ctx.lineTo(sz * 0.62, 0); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = blend < 0.5 ? "#b9c4ff" : "#f2b89b";
      ctx.beginPath(); ctx.moveTo(-sz * 0.12, -sz * 1.0); ctx.lineTo(-sz * 0.55, 0); ctx.lineTo(-sz * 0.12, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(-sz * 0.6, sz * 0.05, sz * 1.25, sz * 0.18);
      ctx.restore();
    }
  }

  function renderAtmoFrame(now){
    const target = activeScene === "sunset" ? 1 : 0;
    const transitioning = Math.abs(target - sceneBlend) > 0.008;
    const onHome = document.body.dataset.stage === "landing";
    if(!document.hidden && (atmoDirty || transitioning || (onHome && now - lastDrawTs >= 42))){
      lastDrawTs = now;
      atmoDirty = false;
      const t = reducedMotion ? 1.2 : (now - startTs) * 0.001;
      sceneBlend += (target - sceneBlend) * (transitioning ? 0.14 : 1);
      if(Math.abs(target - sceneBlend) <= 0.008) sceneBlend = target;
      drawSea(t, sceneBlend);
    }
    if(!reducedMotion) requestAnimationFrame(renderAtmoFrame);
  }

  function setScene(name){
    activeScene = name === "sunset" ? "sunset" : "night";
    document.body.dataset.scene = activeScene;
    atmoDirty = true;
    if(reducedMotion){
      sceneBlend = activeScene === "sunset" ? 1 : 0;
      drawSea(1.2, sceneBlend);
    }
  }

  function syncIndonesiaScene(){
    let hour = new Date().getHours();
    try{
      const fmt = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Jakarta", hour: "numeric", hour12: false });
      const parts = fmt.formatToParts ? fmt.formatToParts(new Date()) : [];
      const hp = parts.find(p=>p.type === "hour");
      const parsed = hp ? parseInt(hp.value, 10) : parseInt(fmt.format(new Date()), 10);
      if(Number.isFinite(parsed)) hour = parsed % 24;
    }catch(e){}
    setScene(hour >= 17 && hour < 19 ? "sunset" : "night");
  }

  state._ui = {
    IS_DEV, enterLanding, enterDashboard, syncStatus, syncDashboard, syncView,
    openByokModal, closeByokModal, openValidation, closeValidation, handleGenerateClick,
    showIdeaError, clearIdeaError, setSideCollapsed, setScene, syncIndonesiaScene,
    showToast, formatModelName, getVendorLogoSvg, getCuratedModels, syncEffortBar,
    setTestModelUi, testActiveModel, applyEnvFlags,
    initSessions, restoreActiveSessionConnect, syncCurrentSession, syncSessionConnect, createNewSession, switchSession, deleteSession,
    toggleAutoProgres, stopAutoProgres, openByokForStage, regenerateStage, syncStageControls
  };

  /* ==================== BOOTSTRAP & EVENT WIRING ==================== */
  if(canvas && ctx){
    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);
    syncIndonesiaScene();
    sceneBlend = activeScene === "sunset" ? 1 : 0;
    requestAnimationFrame(renderAtmoFrame);
    setInterval(syncIndonesiaScene, 60000);
  } else {
    syncIndonesiaScene();
  }

  // Sidebar collapse & navigation
  if(el("btnCollapseSide")) el("btnCollapseSide").addEventListener("click", ()=>setSideCollapsed(true));
  if(el("btnExpandSide")) el("btnExpandSide").addEventListener("click", ()=>{
    if(isNarrow()){
      const open = !el("shell").classList.contains("mobile-side-open");
      setSideCollapsed(!open);
    } else {
      setSideCollapsed(false);
    }
  });
  if(el("sideBackdrop")) el("sideBackdrop").addEventListener("click", ()=>setSideCollapsed(true));

  document.querySelectorAll(".nav-item[data-nav]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      const dest = btn.dataset.nav;
      if(dest === "home"){ createNewSession(false); return; }
      if(dest === "studio"){
        enterDashboard(true);
        const curTab = el("tabs") && el("tabs").querySelector(".tab.on");
        const v = curTab && ["clarify","prd","roadmap","tasks","issues"].includes(curTab.dataset.view)
          ? curTab.dataset.view : (doneStages().slice(-1)[0] || "clarify");
        showView(v);
        return;
      }
      if(dest === "connect"){ openRunnerSection("connect"); return; }
      if(dest === "monitor"){ openRunnerSection("monitor"); return; }
      if(dest === "runner"){ openRunnerSection("cli"); return; }
    });
  });

  // Sidebar Session List clicks (switch / delete)
  if(el("sessionList")){
    el("sessionList").addEventListener("click", (e)=>{
      const del = e.target.closest && e.target.closest("[data-sess-del]");
      if(del){ e.stopPropagation(); deleteSession(del.dataset.sessDel); return; }
      const openBtn = e.target.closest && e.target.closest("[data-sess-open]");
      if(openBtn){ switchSession(openBtn.dataset.sessOpen); }
    });
  }

  // Bottom Sidebar Account Card & Popover
  if(el("btnAccountCard")) el("btnAccountCard").addEventListener("click", (e)=>{ e.stopPropagation(); togglePop("btnAccountCard", "popAccount"); });
  if(el("btnAccDetails")) el("btnAccDetails").addEventListener("click", ()=>{ closeAllPopovers(); openDetailsModal(); });
  if(el("btnAccGuide")) el("btnAccGuide").addEventListener("click", ()=>{ closeAllPopovers(); showView("panduan"); });
  if(el("btnAccAuth")) el("btnAccAuth").addEventListener("click", ()=>{
    closeAllPopovers();
    showToast("Login Akun & Cloud Sync akan hadir pada tahap migrasi Full-Stack.");
  });

  // Quick Guide Drawer
  if(el("btnLandingGuide")) el("btnLandingGuide").addEventListener("click", ()=>{ if(el("guideDrawer")) el("guideDrawer").hidden = false; });
  if(el("btnCloseGuide")) el("btnCloseGuide").addEventListener("click", ()=>{ if(el("guideDrawer")) el("guideDrawer").hidden = true; });
  if(el("guideDrawer")) el("guideDrawer").addEventListener("click", (e)=>{ if(e.target === el("guideDrawer")) el("guideDrawer").hidden = true; });
  if(el("btnOpenFullGuide")) el("btnOpenFullGuide").addEventListener("click", ()=>{
    if(el("guideDrawer")) el("guideDrawer").hidden = true;
    showView("panduan");
  });

  // Command Palette
  if(el("btnOpenCmdk")) el("btnOpenCmdk").addEventListener("click", openCmdk);
  if(el("cmdkInput")) el("cmdkInput").addEventListener("input", ()=>renderCmdk(el("cmdkInput").value));
  if(el("cmdkModal")) el("cmdkModal").addEventListener("click", (e)=>{ if(e.target === el("cmdkModal")) closeCmdk(); });

  // BYOK, Test Model, Reasoning Effort, Details & Validation Modals
  ["btnByokLanding","btnByokDash","btnByokSide"].forEach(id=>{
    if(el(id)) el(id).addEventListener("click", ()=>openByokModal());
  });
  if(el("btnTestModel")) el("btnTestModel").addEventListener("click", testActiveModel);
  if(el("effortBar")) el("effortBar").addEventListener("click", (e)=>{
    const b = e.target.closest && e.target.closest("[data-effort]");
    if(!b || b.hidden) return;
    state.reasoningEffort = b.dataset.effort;
    syncEffortBar();
    persist();
    syncStatus();
  });

  if(el("btnSideEditModels")) el("btnSideEditModels").addEventListener("click", ()=>{ closeDetailsModal(); openByokModal("modelSearch"); });
  if(el("btnCloseByok")) el("btnCloseByok").addEventListener("click", closeByokModal);
  if(el("btnCloseByokDone")) el("btnCloseByokDone").addEventListener("click", closeByokModal);
  if(el("byokModal")) el("byokModal").addEventListener("click", (e)=>{ if(e.target === el("byokModal")) closeByokModal(); });

  if(el("btnOpenDetailsModal")) el("btnOpenDetailsModal").addEventListener("click", openDetailsModal);
  if(el("btnCloseDetails")) el("btnCloseDetails").addEventListener("click", closeDetailsModal);
  if(el("btnCloseDetailsDone")) el("btnCloseDetailsDone").addEventListener("click", closeDetailsModal);
  if(el("detailsModal")) el("detailsModal").addEventListener("click", (e)=>{ if(e.target === el("detailsModal")) closeDetailsModal(); });
  if(el("btnSideEditIdea")) el("btnSideEditIdea").addEventListener("click", ()=>{ closeDetailsModal(); enterLanding(); if(el("idea")) el("idea").focus(); });

  if(el("valClose")) el("valClose").addEventListener("click", closeValidation);
  if(el("valCloseX")) el("valCloseX").addEventListener("click", closeValidation);
  if(el("validationModal")) el("validationModal").addEventListener("click", (e)=>{ if(e.target === el("validationModal")) closeValidation(); });
  if(el("valOpenByok")) el("valOpenByok").addEventListener("click", ()=>{
    closeValidation();
    openByokModal(!el("apiKey").disabled && !el("apiKey").value.trim() ? "apiKey" : "modelSearch");
  });
  if(el("valUseDemo")) el("valUseDemo").addEventListener("click", ()=>{
    if(!IS_DEV) return;
    closeValidation();
    el("provider").value = "demo";
    el("provider").onchange();
    if(!el("idea").value.trim()) el("idea").value = "Aplikasi pencatat pesanan warung di HP, kasir tinggal ketuk item, otomatis rekap harian.";
    runAll(false);
  });

  if(el("btnToggleKey")) el("btnToggleKey").addEventListener("click", ()=>{
    const input = el("apiKey"), btn = el("btnToggleKey");
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    btn.setAttribute("aria-pressed", String(show));
    btn.setAttribute("aria-label", show ? "Sembunyikan API key" : "Tampilkan API key");
  });

  // Composer Popovers & Pills
  function togglePop(btnId, popId){
    const pop = el(popId), btn = el(btnId);
    if(!pop || !btn) return;
    const willOpen = pop.hidden;
    closeAllPopovers();
    if(willOpen){
      if(popId === "landingOptionsPanel") mountBriefFields("landingOptionsSlot");
      pop.hidden = false;
      btn.setAttribute("aria-expanded", "true");
    }
  }
  if(el("btnToggleBriefOpts")) el("btnToggleBriefOpts").addEventListener("click", (e)=>{ e.stopPropagation(); togglePop("btnToggleBriefOpts", "landingOptionsPanel"); });
  if(el("btnCloseBriefOpts")) el("btnCloseBriefOpts").addEventListener("click", closeAllPopovers);
  if(el("landingOptionsPanel")) el("landingOptionsPanel").addEventListener("click", (e)=>{ if(e.target === el("landingOptionsPanel")) closeAllPopovers(); });
  if(el("btnStarterPill")) el("btnStarterPill").addEventListener("click", (e)=>{ e.stopPropagation(); togglePop("btnStarterPill", "popStarter"); });
  if(el("btnStudioMore")) el("btnStudioMore").addEventListener("click", (e)=>{ e.stopPropagation(); togglePop("btnStudioMore", "popStudioMore"); });
  document.addEventListener("click", (e)=>{ if(!e.target.closest(".pop-anchor") && !e.target.closest(".brief-popover-card") && e.target !== el("btnToggleBriefOpts")) closeAllPopovers(); });

  document.querySelectorAll("[data-starter-opt]").forEach(opt=>{
    opt.addEventListener("click", ()=>{
      if(el("starterPilih")){
        el("starterPilih").value = opt.dataset.starterOpt;
        el("starterPilih").dispatchEvent(new Event("change", { bubbles:true }));
      }
      closeAllPopovers();
      syncComposerControls();
    });
  });

  document.querySelectorAll("[data-mode-toggle]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      const wantDemo = btn.dataset.modeToggle === "demo";
      if(wantDemo && !IS_DEV) return;
      el("provider").value = wantDemo ? "demo" : (lastProvider === "demo" ? "openrouter" : lastProvider);
      el("provider").onchange();
    });
  });

  document.querySelectorAll("[data-idea-sample]").forEach(chip=>{
    chip.addEventListener("click", ()=>{
      if(el("idea")){
        el("idea").value = chip.dataset.ideaSample;
        clearIdeaError();
        syncComposerControls();
        el("idea").focus();
      }
    });
  });

  if(el("btnQuickDemo")) el("btnQuickDemo").addEventListener("click", ()=>{
    if(!IS_DEV) return;
    if(!el("idea").value.trim()) el("idea").value = "Aplikasi pencatat pesanan warung di HP, kasir tinggal ketuk item, otomatis rekap harian.";
    el("provider").value = "demo";
    el("provider").onchange();
    clearIdeaError();
    runAll(true);
  });

  if(el("btnResumeDash")) el("btnResumeDash").addEventListener("click", ()=>{
    enterDashboard();
    showView(doneStages().slice(-1)[0] || "clarify");
  });
  if(el("btnBackLanding")) el("btnBackLanding").addEventListener("click", ()=>enterLanding());
  if(el("btnMenuRaw")) el("btnMenuRaw").addEventListener("click", ()=>{ closeAllPopovers(); showView("raw"); });
  if(el("btnMenuRerun")) el("btnMenuRerun").addEventListener("click", ()=>{ closeAllPopovers(); handleGenerateClick(true); });
  if(el("btnMenuRestore")) el("btnMenuRestore").addEventListener("click", ()=>{ closeAllPopovers(); restorePrev(); });
  if(el("btnMenuDeleteSession")) el("btnMenuDeleteSession").addEventListener("click", ()=>{ closeAllPopovers(); if(state.sessionId) deleteSession(state.sessionId); });
  if(el("btnStudioToConnect")) el("btnStudioToConnect").addEventListener("click", ()=>openRunnerSection("connect"));
  if(el("btnTabModel")) el("btnTabModel").addEventListener("click", ()=>openByokForStage(el("btnTabModel").dataset.stage || "clarify"));
  if(el("btnTabRegen")) el("btnTabRegen").addEventListener("click", ()=>regenerateStage(el("btnTabRegen").dataset.stage || "clarify", true));
  if(el("dashRunBtn")) el("dashRunBtn").addEventListener("click", ()=>handleGenerateClick(false));

  if(el("idea")){
    el("idea").addEventListener("input", ()=>{ clearIdeaError(); syncComposerControls(); });
    el("idea").addEventListener("keydown", (e)=>{
      if((e.ctrlKey || e.metaKey) && e.key === "Enter"){ e.preventDefault(); handleGenerateClick(false); }
    });
  }

  if(el("apiKey")){
    el("apiKey").addEventListener("input", ()=>{
      state.keyStatus = "idle"; state.keyError = "";
      setTestModelUi("idle", "Belum dites");
      syncStatus();
    });
  }

  if(el("modelList")){
    el("modelList").addEventListener("keydown", (e)=>{
      if(e.key !== "Enter" && e.key !== " ") return;
      const r = e.target.closest && e.target.closest(".mrow");
      if(!r || !r.dataset.id) return;
      e.preventDefault();
      setStageModel(state.pickerStage || "prd", r.dataset.id, e.ctrlKey || e.metaKey);
      renderModelList();
    });
  }

  document.addEventListener("keydown", (e)=>{
    if((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k"){ e.preventDefault(); openCmdk(); return; }
    if(e.key !== "Escape") return;
    if(el("cmdkModal") && !el("cmdkModal").hidden){ closeCmdk(); return; }
    if(el("validationModal") && !el("validationModal").hidden){ closeValidation(); return; }
    if(el("byokModal") && !el("byokModal").hidden){ closeByokModal(); return; }
    if(el("detailsModal") && !el("detailsModal").hidden){ closeDetailsModal(); return; }
    if(el("guideDrawer") && !el("guideDrawer").hidden){ el("guideDrawer").hidden = true; return; }
    closeAllPopovers();
    if(isNarrow() && el("shell") && el("shell").classList.contains("mobile-side-open")) setSideCollapsed(true);
  });

  // Gentle morphing headline on Home
  const headlines = [
    'Mau bangun <em>produk apa</em> hari ini?',
    'Ubah ide jadi <em>PRD &amp; roadmap</em> terukur.',
    'Susun <em>task siap eksekusi</em> untuk agen.'
  ];
  let hlIdx = 0;
  if(!reducedMotion && el("homeHeadline")){
    setInterval(()=>{
      if(document.body.dataset.stage !== "landing") return;
      const h = el("homeHeadline");
      if(!h) return;
      h.style.opacity = "0"; h.style.filter = "blur(4px)";
      setTimeout(()=>{
        hlIdx = (hlIdx + 1) % headlines.length;
        h.innerHTML = headlines[hlIdx];
        h.style.opacity = "1"; h.style.filter = "blur(0px)";
      }, 260);
    }, 5500);
  }
})();

el("out").addEventListener("click", (e)=>{
  const cliTab = e.target.closest && e.target.closest("[data-cli-tab]");
  if(cliTab){ state._runnerCliTab = cliTab.dataset.cliTab; draw("runner"); return; }
  const act = e.target.closest && e.target.closest("[data-act]");
  if(act){ outAction(act.dataset.act, act); return; }
  const bh = e.target.closest && e.target.closest("[data-bhsave]");
  if(bh){ simpanBehavior(bh.dataset.bhsave); return; }
  const pill = e.target.closest && e.target.closest(".stat");  if(!pill || !state.docs.tasks) return;
  const order = ["belum mulai","sedang","selesai","gagal","terkendala"];
  const t = (state.docs.tasks.tasks||[]).find(x=>x.id === pill.dataset.tid);
  if(!t) return;
  const kini = normStatus(t.status) || (String(t.status || "").trim().toLowerCase() === "terkendala" ? "terkendala" : "belum mulai");
  t.status = order[(order.indexOf(kini) + 1) % order.length];
  state.issues = collectPlanIssues(state.docs, !!readCfg().starter);
  state.docs.issues = state.issues;
  saveDocs(); refreshRail();
  draw(el("tabs").querySelector(".tab.on").dataset.view);
});
/* editor gerbang: satu jalur data-g="path.datar" -> gates() -> localStorage */
el("out").addEventListener("change", (e)=>{
  const t = e.target, p = t.dataset && t.dataset.g;
  if(t.dataset && t.dataset.p === "dir"){ savePkgDir(t.value.trim()); draw("runner"); return; }
  if(t.dataset && t.dataset.p === "conn"){ state.pkgConn = t.value; draw("runner"); return; }
  if(t.dataset && t.dataset.c === "path" && state.connect){ state.connect.path = t.value; return; }
  if(!p) return;
  if(p === "__agent"){ applyAgentPreset(t.value); draw("runner"); return; }
  let v;
  if(t.type === "checkbox") v = t.checked;
  else if(/(^|\.)args$|contArgs$/.test(p)) v = argLines(t.value);
  else if(p === "limits.maxCostUsd" || p === "limits.maxTokens" || p === "limits.maxCallsPerRun"){
    const s = String(t.value).trim();
    if(!s) v = null;
    else {
      const n = Number(s.replace(",", "."));
      if(!Number.isFinite(n) || n < 0){ const lama = getGatePath(p); t.value = lama == null ? "" : String(lama); return; }
      v = p === "limits.maxCostUsd" ? n : Math.round(n);
    }
  }
  else if(p.indexOf("limits.") === 0 || p.indexOf("metrics.") !== -1 || p === "agent.timeoutMin"){
    const n = num(t.value);
    if(n == null || n < 0){ t.value = String(getGatePath(p)); return; }
    v = Math.round(n);
  }
  else v = t.value;
  setGatePath(p, v);
  if(p.indexOf("limits.") === 0){ const on = el("tabs").querySelector(".tab.on"); if(on && on.dataset.view === "runner") draw("runner"); }
});
el("provider").onchange = ()=>{
  const prof = PROFILES[el("provider").value] || PROFILES.openrouter;
  el("baseUrl").value = prof.baseUrl;
  el("apiKey").disabled = !prof.needsKey;
  if(prof.placeholder) el("apiKey").placeholder = prof.placeholder;
  el("apiKey").value = keyFor({ provider: el("provider").value, baseUrl: el("baseUrl").value });
  state.modelCatalog = []; state.price = {}; state.varPrice = {}; state.catalog = {};
  state.keyStatus = prof.needsKey ? "idle" : "verified";
  state.keyError = "";
  el("modelStat").textContent = prof.needsKey ? "katalog belum dimuat" : "siap dipakai tanpa API key";
  if(state._ui && state._ui.setTestModelUi) state._ui.setTestModelUi("idle", "Belum dites");
  persist(); renderStageModelInputs();
  renderModelList();
  if(state._ui) state._ui.syncStatus();
};
el("loadModels").onclick = loadModels;
el("runAll").onclick = ()=>{ if(state._ui) state._ui.handleGenerateClick(false); else runAll(false); };
el("rerunAll").onclick = ()=>{ if(state._ui) state._ui.handleGenerateClick(true); else runAll(true); };
el("clearDocs").onclick = clearDocs;
el("restorePrev").onclick = restorePrev;
el("stop").onclick = ()=>{ if(state.abort) state.abort.abort(); };
["idea","projectName","constraints","audience","language","targetAgent","starterPilih","temperature","maxTokens","jsonMode","seedMode","reuse","autoTambal","clarifyInteraktif","saveKey","baseUrl"]
  .forEach(id=>el(id).addEventListener("change", ()=>{ persist(); updateSavedLabel(); if(state._ui) state._ui.syncDashboard(); }));
el("apiKey").addEventListener("change", ()=>{
  persist();
  const k = el("apiKey").value.trim();
  if(k.length > 12 && (PROFILES[el("provider").value] || {}).listable && !state.modelCatalog.length){
    el("modelStat").textContent = "Memvalidasi key..."; loadModels();
  }
});
el("presets").addEventListener("click", (e)=>{
  const b = e.target.closest("[data-preset]"); if(!b) return;
  const p = PRESETS[b.dataset.preset]; if(!p) return;
  const known = state.modelCatalog.length ? Object.keys(state.catalog) : [];
  const miss = [];
  const pick = (id)=>{
    if(!known.length) return id;
    if(state.catalog[id]) return id;
    if(state.catalog[id + ":free"]) return id + ":free";
    const alt = known.filter(k=>k.split("/")[1] === id.split("/")[1])[0];
    if(alt) return alt;
    miss.push(id); return null;
  };
  for(const s of STAGE_KEYS){ const id = pick(p[s]); if(id) state.stageModels[s] = id; }
  renderStageModelInputs(); persist();
  renderModelList();
  if(miss.length) el("modelStat").textContent = "Preset dipasang, tidak ada padanan untuk " + miss.join(", ");
});
el("stageModels").addEventListener("click", (e)=>{
  const btn = e.target.closest("[data-pick]");
  if(btn){ openPicker(btn.dataset.pick); return; }
  const row = e.target.closest(".srow");
  if(row && row.dataset.row) openPicker(row.dataset.row);
});
el("modelList").addEventListener("click", (e)=>{
  const r = e.target.closest(".mrow"); if(!r || !r.dataset.id) return;
  const stage = state.pickerStage || "prd";
  setStageModel(stage, r.dataset.id, e.ctrlKey || e.metaKey);
  if(el("manualModel").value) el("manualModel").value = r.dataset.id;
  renderModelList();
});
el("modelSearch").addEventListener("input", renderModelList);
el("modelSort").addEventListener("change", renderModelList);
el("freeOnly").addEventListener("change", renderModelList);
el("applyOne").onclick = ()=>applyManual(false);
el("applyAll").onclick = ()=>applyManual(true);
el("manualModel").addEventListener("keydown", (e)=>{ if(e.key === "Enter") applyManual(e.ctrlKey || e.shiftKey); });
restore();
if(state._ui && state._ui.applyEnvFlags) state._ui.applyEnvFlags();
if(location.protocol.indexOf("http") === 0) ensureWorkerSource();
el("baseUrl").value = el("baseUrl").value || (PROFILES[el("provider").value] || PROFILES.openrouter).baseUrl;
el("apiKey").disabled = !(PROFILES[el("provider").value] || PROFILES.openrouter).needsKey;
state.keyStatus = (PROFILES[el("provider").value] || PROFILES.openrouter).needsKey ? "idle" : "verified";
state.stageModels = state.stageModels || {};
renderStageModelInputs();
tabs();
rail();
drawActions();
refreshRail();
updateSavedLabel();
draw(doneStages().slice(-1)[0] || "clarify");
if(state._ui){ state._ui.initSessions(); state._ui.enterLanding(); }
el("cekKredit").onclick = cekKredit;
bacaKoneksi().then((rec)=>{
  if(state._ui && state._ui.restoreActiveSessionConnect){
    state._ui.restoreActiveSessionConnect(rec);
    return;
  }
  if(rec && rec.handle && rec.path){
    state.lastConnect = rec;
    if(state._ui) state._ui.syncDashboard();
    if(el("tabs").querySelector(".tab.on") && el("tabs").querySelector(".tab.on").dataset.view === "runner") draw("runner");
  }
}).catch(()=>{});
if((PROFILES[el("provider").value] || {}).listable && (el("apiKey").value.trim().length > 12 || el("provider").value === "ollama")){
  el("modelStat").textContent = "Memvalidasi key dan memuat katalog..."; loadModels();
}
