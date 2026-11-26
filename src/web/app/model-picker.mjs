/* Model catalog, stage model picker and cost estimate UI. */
import { el, escA } from "./dom.mjs";
import { PROFILES, STAGE_KEYS, STAGE_MODEL_DEFAULT, persist, readCfg, state } from "./state.mjs";

export const PRESETS = {
  hemat:    {clarify:"z-ai/glm-5.3-flash", prd:"z-ai/glm-5.3-flash", roadmap:"z-ai/glm-5.3-flash", tasks:"minimax/minimax-m3.1-flash", audit:"z-ai/glm-5.3-flash"},
  seimbang: {clarify:"deepseek/deepseek-v4.1-flash", prd:"deepseek/deepseek-v4.1-flash", roadmap:"deepseek/deepseek-v4.1-flash", tasks:"qwen/qwen3-coder-flash", audit:"deepseek/deepseek-v4.1-flash"},
  kualitas: {clarify:"deepseek/deepseek-v4.1-flash-1017", prd:"moonshotai/kimi-k2.6", roadmap:"deepseek/deepseek-v4.1-flash-1017", tasks:"qwen/qwen3-coder", audit:"deepseek/deepseek-v4.1-flash-1017"}
};

/* perkiraan [token masukan, token keluaran] per tahap untuk satu jalan penuh */
export const STAGE_TOKEN_GUESS = {clarify:[2400,1300], prd:[3400,3600], roadmap:[5000,2400], tasks:[6000,1800], audit:[6800,3000]};

export const IDR = 16500;

export const priceOf = (id)=>state.price[String(id||"").trim()] || null;

export const fmtMoney = (v)=>"$" + (v < 0.01 ? v.toFixed(4) : v.toFixed(3));

export const perM = (v)=>"$" + (Number(v)*1e6).toFixed(2);

export function shortName(id){ const s = String(id||"").split("/"); return s[s.length-1]; }

export function currentModels(){
  const out = {};
  for(const s of STAGE_KEYS){
    const i = document.querySelector('input[type=hidden][data-stage="' + s + '"]');
    out[s] = i ? i.value.trim() : (state.stageModels[s] || STAGE_MODEL_DEFAULT[s] || "");
  }
  return out;
}

export function renderStageModelInputs(){
  const wrap = el("stageModels"); wrap.innerHTML = "";
  const saved = state.stageModels || {};
  const isDemo = el("provider").value === "demo";
  const labels = {clarify:"Clarify", prd:"PRD", roadmap:"Roadmap", tasks:"Tasks", audit:"Audit"};
  if(!state.pickerStage) state.pickerStage = "clarify";
  const targetBadge = el("pickerTargetStage");
  if(targetBadge) targetBadge.textContent = labels[state.pickerStage] || state.pickerStage;
  const fmtName = (mid)=>(state._ui && state._ui.formatModelName) ? state._ui.formatModelName(mid) : shortName(mid).toUpperCase();
  const vLogo = (mid)=>(state._ui && state._ui.getVendorLogoSvg) ? state._ui.getVendorLogoSvg(mid) : "";
  for(const s of STAGE_KEYS){
    const id = Object.prototype.hasOwnProperty.call(saved, s) ? saved[s] : STAGE_MODEL_DEFAULT[s];
    const cat = state.catalog[id] || null;
    const p = priceOf(id);
    const free = (p && !p.prompt && !p.completion) || /:free$/i.test(id || "");
    const row = document.createElement("div");
    row.className = "srow" + (state.pickerStage === s ? " on" : "");
    row.dataset.row = s;
    const prText = isDemo ? "mode demo"
      : p ? perM(p.prompt) + "/" + perM(p.completion) + "/M"
      : (state.modelCatalog.length ? (state.varPrice[id] ? "provider" : "manual") : "siap");
    row.innerHTML = '<span class="v-logo" aria-hidden="true">' + vLogo(id) + '</span>' +
      '<div class="stage-m-info">' +
        '<div class="stage-m-top"><span class="st">' + escA(labels[s] || s) + '</span><span class="pr">' + escA(prText) + '</span></div>' +
        '<span class="nm" title="' + escA(id) + '">' + (id ? escA(fmtName(id)) : '<span class="warn">BELUM DIPILIH</span>') +
          (cat && cat.ctx ? '<span class="tag">' + Math.round(cat.ctx/1000) + 'k</span>' : '') +
          (free ? '<span class="tag free">FREE</span>' : '') + '</span>' +
      '</div>' +
      '<button type="button" class="pick sm" data-pick="' + s + '">' + (state.pickerStage === s ? "aktif" : "pilih") + '</button>';
    wrap.appendChild(row);
    const hidden = document.createElement("input");
    hidden.type = "hidden"; hidden.dataset.stage = s; hidden.value = id || "";
    wrap.appendChild(hidden);
  }
  const cur = currentModels();
  if(el("presets")){
    for(const b of el("presets").querySelectorAll("button")){
      const pr = PRESETS[b.dataset.preset] || {};
      b.classList.toggle("on", STAGE_KEYS.every(s=>cur[s] === pr[s]));
    }
  }
  updateCostGuess();
  if(state._ui){
    if(state._ui.syncEffortBar) state._ui.syncEffortBar();
    state._ui.syncStatus();
  }
}

export function setStageModel(stage, id, allStages){
  const targets = allStages ? STAGE_KEYS : [stage];
  for(const s of targets){
    let h = document.querySelector('input[type=hidden][data-stage="' + s + '"]');
    if(!h){ h = document.createElement("input"); h.type="hidden"; h.dataset.stage = s; el("stageModels").appendChild(h); }
    h.value = id;
    state.stageModels = Object.assign({}, state.stageModels, {[s]: id});
  }
  persist(); renderStageModelInputs();
}

export function openPicker(stage){
  state.pickerStage = stage || state.pickerStage || "clarify";
  const picker = el("picker");
  if(picker) picker.hidden = false;
  renderStageModelInputs();
  if(!state.modelCatalog.length && PROFILES[el("provider").value].listable && (el("apiKey").value.trim().length > 12 || el("provider").value === "ollama")){
    el("modelStat").textContent = "Memuat katalog model...";
    loadModels();
  }
  renderModelList();
  el("manualModel").value = currentModels()[state.pickerStage] || "";
  if(el("byokModal") && !el("byokModal").hidden) el("modelSearch").focus();
}

export function modelMatches(m, q){
  if(!q.length) return true;
  const hay = (m.id + " " + (m.name||"") + " " + (m.description||"")).toLowerCase();
  return q.every(t=>hay.includes(t));
}

export function renderModelList(){
  const q = String(el("modelSearch").value||"").toLowerCase().split(/\s+/).filter(Boolean);
  const sort = el("modelSort").value;
  const onlyFree = el("freeOnly").checked;
  const chosen = currentModels();
  const used = new Set(STAGE_KEYS.map(s=>chosen[s]));
  let list = state.modelCatalog.filter(m=>m && m.id && modelMatches(m,q));
  if(onlyFree) list = list.filter(m=>{ const p = state.price[m.id]; return p && !p.prompt && !p.completion; });
  const price = (m)=>{ const p = state.price[m.id]; return p ? p.prompt + p.completion : 9; };
  if(sort === "price") list.sort((a,b)=>price(a)-price(b) || (b.context_length||0)-(a.context_length||0));
  if(sort === "ctx") list.sort((a,b)=>(b.context_length||0)-(a.context_length||0) || price(a)-price(b));
  if(sort === "name") list.sort((a,b)=>a.id.localeCompare(b.id));
  if(onlyFree){
    const f = list.filter(m=>/:free$/.test(m.id)), o = list.filter(m=>!/:free$/.test(m.id));
    list = f.concat(o);
  }
  const box = el("modelList");
  const fmtName = (mid)=>(state._ui && state._ui.formatModelName) ? state._ui.formatModelName(mid) : shortName(mid).toUpperCase();
  const vLogo = (mid)=>(state._ui && state._ui.getVendorLogoSvg) ? state._ui.getVendorLogoSvg(mid) : "";
  if(!state.modelCatalog.length){
    box.innerHTML = '<div class="mstat">Katalog belum dimuat. Isi API key lalu klik <b>Test Key &amp; Muat Model</b> di atas, atau tempel ID model manual di bawah.</div>';
  } else {
    box.innerHTML = list.slice(0, 80).map(m=>{
      const p = state.price[m.id];
      const free = (p && !p.prompt && !p.completion) || /:free$/i.test(m.id);
      const stages = STAGE_KEYS.filter(s=>chosen[s] === m.id);
      return '<div class="mrow' + (stages.length ? " on" : "") + '" data-id="' + escA(m.id) + '" role="button" tabindex="0">' +
        '<span class="v-logo" aria-hidden="true">' + vLogo(m.id) + '</span>' +
        '<div class="mrow-main">' +
        '<div class="mn">' + escA(fmtName(m.id)) + (free?'<span class="tag free">FREE</span>':'') +
        (stages.length ? '<span class="tag">' + stages.join(", ") + '</span>' : '') + '</div>' +
        '<div class="mi">' + escA(m.id) + '</div></div><div class="meta">' +
        (m.context_length ? Math.round(m.context_length/1000) + "k ctx" : "") +
        (p ? "<br>" + perM(p.prompt) + " / " + perM(p.completion) + " /M"
          : (state.varPrice[m.id] ? "<br>tarif provider" : "")) +
        '</div></div>';
    }).join("") || '<div class="mstat">Tidak ada model yang cocok. Ubah kata kunci pencarian atau tempel ID manual di bawah.</div>';
  }
  el("pickerStat").textContent = state.modelCatalog.length
    ? list.length + " model cocok" + (list.length > 80 ? " (menampilkan 80 pertama, persempit pencarian)" : "") +
      (state.pickerStage ? " · klik = pasang ke " + state.pickerStage + " · Ctrl+klik = semua tahap" : "")
    : "Katalog belum dimuat";
}

export function updateCostGuess(){
  if(el("provider").value === "demo"){ el("costGuess").textContent = "Mode demo: tidak ada panggilan API, tanpa biaya."; return; }
  const m = currentModels(); let sum = 0, known = 0; const miss = [];
  const adaRoadmap = !!(state.docs.roadmap && (state.docs.roadmap.milestones||[]).length);
  const chunks = Math.max(1, adaRoadmap ? state.docs.roadmap.milestones.length : 4);
  for(const s of STAGE_KEYS){
    const p = priceOf(m[s]); const g = STAGE_TOKEN_GUESS[s];
    if(!p){ miss.push(s); continue; }
    known++; sum += (s === "tasks" ? chunks : 1) * (g[0]*p.prompt + g[1]*p.completion);
  }
  if(!known){ el("costGuess").textContent = "Jalankan Test Key & Muat Model untuk melihat estimasi biaya."; return; }
  el("costGuess").textContent = "Perkiraan 1 run penuh: " + fmtMoney(sum) + " (sekitar Rp " +
    Math.round(sum*IDR).toLocaleString("id-ID") + ", kurs Rp" + IDR.toLocaleString("id-ID") + "/USD)" +
    (miss.length ? " · " + miss.join(", ") + " belum terhitung" : "") +
    " · sekitar " + (3 + chunks) + " panggilan AI (batas 240 detik per panggilan).";
}

/* Baca sisa kredit TANPA memanggil model: GET /api/v1/key gratis menurut dokumentasi
   OpenRouter (membaca key/usage/credits tidak dihitung sebagai request inferensi). */
export async function cekKredit(){
  const cfg = readCfg(), out = el("kreditStat");
  if(cfg.provider !== "openrouter"){ out.textContent = "Khusus provider OpenRouter"; return; }
  if(!cfg.apiKey){ out.textContent = "Isi API key dulu"; el("apiKey").focus(); return; }
  out.textContent = "Mengecek...";
  try{
    const r = await fetch("https://openrouter.ai/api/v1/key", { headers:{ Authorization:"Bearer " + cfg.apiKey } });
    if(!r.ok){
      if(r.status === 401){ state.keyStatus = "invalid"; state.keyError = "HTTP 401: key salah atau kedaluwarsa"; }
      out.textContent = r.status === 401 ? "401: key salah/kedaluwarsa"
        : r.status === 402 ? "402: kredit habis atau batas key tercapai"
        : r.status === 429 ? "429: rate limit, coba lagi sebentar"
        : "HTTP " + r.status + ", cek openrouter.ai/credits";
      if(state._ui) state._ui.syncStatus();
      return;
    }
    const j = await r.json(), d = j.data || j;
    const sisa = d.limit_remaining == null ? "tanpa batas" : "$" + Number(d.limit_remaining).toFixed(4);
    const pakai = Number(d.usage || 0).toFixed(4);
    const harian = d.usage_daily == null ? "-" : "$" + Number(d.usage_daily).toFixed(4);
    out.textContent = "Sisa " + sisa + " · terpakai $" + pakai + " · hari ini " + harian;
    state.kredit = { at:new Date().toISOString(), sisa, pakai, harian };
    if(state._ui) state._ui.syncStatus();
  }catch(e){
    out.textContent = "Gagal baca (CORS/jaringan), cek manual di openrouter.ai/credits";
  }
}

export async function loadModels(){
  const cfg = readCfg();
  if(cfg.provider === "demo"){
    state.keyStatus = "verified"; state.keyError = "";
    el("modelStat").textContent = "Mode demo: katalog model tidak dipakai";
    if(state._ui) state._ui.syncStatus();
    return;
  }
  if(!/^https?:\/\//.test(cfg.baseUrl)){
    state.keyStatus = "invalid"; state.keyError = "Base URL tidak valid";
    el("modelStat").textContent = "Base URL tidak valid";
    if(state._ui) state._ui.syncStatus();
    return;
  }
  if((PROFILES[cfg.provider] || {}).needsKey && !cfg.apiKey){
    state.keyStatus = "idle"; state.keyError = "API key belum diisi";
    el("modelStat").textContent = "Isi API key terlebih dahulu sebelum mengetes";
    el("apiKey").focus();
    if(state._ui) state._ui.syncStatus();
    return;
  }
  state.keyStatus = "checking"; state.keyError = "";
  el("modelStat").textContent = "Memvalidasi key dan mengunduh katalog...";
  el("loadModels").disabled = true;
  if(state._ui) state._ui.syncStatus();
  try{
    if(cfg.provider === "openrouter" && cfg.apiKey){
      const keyRes = await fetch("https://openrouter.ai/api/v1/key", { headers:{ Authorization:"Bearer " + cfg.apiKey } });
      if(keyRes.status === 401 || keyRes.status === 403){
        throw new Error("HTTP " + keyRes.status + " (API key tidak valid atau ditolak)");
      }
      if(keyRes.ok){
        try{
          const kj = await keyRes.json(), kd = kj.data || kj;
          const sisa = kd.limit_remaining == null ? "tanpa batas" : "$" + Number(kd.limit_remaining).toFixed(4);
          const pakai = Number(kd.usage || 0).toFixed(4);
          const harian = kd.usage_daily == null ? "-" : "$" + Number(kd.usage_daily).toFixed(4);
          if(el("kreditStat")) el("kreditStat").textContent = "Sisa " + sisa + " · terpakai $" + pakai + " · hari ini " + harian;
        }catch(e){}
      }
    }
    const reqHeaders = {};
    if(cfg.apiKey){
      if(cfg.provider === "anthropic"){
        reqHeaders["x-api-key"] = cfg.apiKey;
        reqHeaders["anthropic-version"] = "2023-06-01";
        reqHeaders["anthropic-dangerous-direct-browser-access"] = "true";
      } else {
        reqHeaders.Authorization = "Bearer " + cfg.apiKey;
      }
    }
    let list = [], fromCurated = false;
    try{
      const res = await fetch(cfg.baseUrl.replace(/\/$/,"") + "/models", {headers: reqHeaders});
      if(res.status === 401 || res.status === 403) throw new Error("HTTP " + res.status + " (API key salah atau ditolak)");
      if(!res.ok) throw new Error("HTTP " + res.status);
      const j = await res.json();
      list = (j.data || j.models || []).filter(m=>m && m.id);
    }catch(fetchErr){
      const msg = String(fetchErr && fetchErr.message || fetchErr);
      if(/HTTP (?:401|403)/.test(msg)) throw fetchErr;
      const curated = (state._ui && state._ui.getCuratedModels) ? state._ui.getCuratedModels(cfg.provider) : [];
      if(curated.length){
        list = curated;
        fromCurated = true;
      } else {
        throw fetchErr;
      }
    }
    if(!list.length){
      const curated = (state._ui && state._ui.getCuratedModels) ? state._ui.getCuratedModels(cfg.provider) : [];
      if(curated.length){ list = curated; fromCurated = true; }
      else throw new Error("respons tidak berisi daftar model");
    }
    list.sort((a,b)=>a.id.localeCompare(b.id));
    state.modelCatalog = list; state.price = {}; state.varPrice = {}; state.catalog = {};
    for(const m of list){
      const p = m.pricing || {};
      const pr = parseFloat(p.prompt), pc = parseFloat(p.completion);
      if(Number.isFinite(pr) && Number.isFinite(pc) && pr >= 0 && pc >= 0){
        state.price[m.id] = {prompt:pr, completion:pc};
      } else {
        state.varPrice[m.id] = true;
      }
      state.catalog[m.id] = {ctx: m.context_length||0, name: m.name||m.id};
    }
    state.keyStatus = "verified"; state.keyError = "";
    const free = list.filter(m=>{ const p = state.price[m.id]; return (p && !p.prompt && !p.completion) || /:free$/i.test(m.id); }).length;
    el("modelStat").textContent = fromCurated
      ? "Katalog kurasi " + ((PROFILES[cfg.provider] && PROFILES[cfg.provider].label) || cfg.provider) + " (" + list.length + " model) · klik Test Model untuk cek koneksi"
      : "Key valid · " + list.length + " model tersedia" + (free ? " · " + free + " gratis" : "");
    renderModelList();
    renderStageModelInputs();
  }catch(e){
    state.keyStatus = "invalid"; state.keyError = String(e.message||e).slice(0,90);
    el("modelStat").textContent = "Gagal validasi: " + state.keyError;
  }finally{
    el("loadModels").disabled = false;
    if(state._ui) state._ui.syncStatus();
  }
}

export function applyManual(allStages){
  const id = el("manualModel").value.trim();
  if(!id){ el("manualModel").focus(); return; }
  setStageModel(state.pickerStage || "prd", id, allStages);
  renderModelList();
}
