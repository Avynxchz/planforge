/* Deterministic command and browser behavior sanitizers for generated plan tasks. */
import { taskUi } from "../../shared/behavior-spec.mjs";

export function escapeNewlinesInQuotes(command){
  const source = String(command == null ? "" : command);
  let out = "", quote = null, escaped = false;
  for(let i = 0; i < source.length; i++){
    const ch = source[i];
    if((ch === "\n" || ch === "\r") && quote){
      if(ch === "\r" && source[i+1] === "\n") i++;
      out += "\\n";
      escaped = false;
      continue;
    }
    out += ch;
    if(escaped){ escaped = false; continue; }
    if(ch === "\\"){ escaped = true; continue; }
    if(quote){
      if(ch === quote) quote = null;
    }else if(ch === "'" || ch === '"') quote = ch;
  }
  return out;
}

export function sanitizeVerificationCommand(command){
  const inspect = arguments[1];
  const ephemeralServerName = code=>{
    let match = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*[^;\n]*?\.\s*listen\s*\(\s*0\b/.exec(code);
    if(match) return match[1];
    match = /\b([A-Za-z_$][\w$]*)\s*\.\s*listen\s*\(\s*0\b/.exec(code);
    return match ? match[1] : null;
  };
  const stripWorkspaceCd = value=>String(value).replace(/^\s*(?:cd|pushd)\s+\/workspace(?:\/[^\s;&|]*)?\s*(?:&&|;)\s*/i, "");
  const normalize = value=>stripWorkspaceCd(escapeNewlinesInQuotes(value)).replace(/\bnode(?:\.exe)?\s+--test\s+(?:-e|--eval)\b/gi, match=>
    match.replace(/\s+--test(?=\s)/i, ""));
  const vm = typeof process !== "undefined" && typeof process.getBuiltinModule === "function"
    ? process.getBuiltinModule("node:vm") : null;
  const parse = code=>{ if(vm) new vm.Script(code); else new Function(code); };
  const nodeEval = value=>{
    const match = /\bnode(?:\.exe)?\s+(?:-e|--eval)\s+/i.exec(value);
    if(!match) return null;
    let start = match.index + match[0].length;
    while(start < value.length && /\s/.test(value[start])) start++;
    const quote = value[start] === "'" || value[start] === '"' ? value[start] : null;
    const codeStart = start + (quote ? 1 : 0);
    if(!quote) return { code:value.slice(codeStart), start:codeStart, end:value.length, quote:null, closed:true };
    let escaped = false;
    for(let i=codeStart; i<value.length; i++){
      const ch = value[i];
      if(escaped){ escaped = false; continue; }
      if(ch === "\\"){ escaped = true; continue; }
      if(ch === quote)
        return { code:value.slice(codeStart, i), start:codeStart, end:i, quote, closed:true, suffixStart:i+1 };
    }
    return { code:value.slice(codeStart), start:codeStart, end:value.length, quote, closed:false };
  };
  const delimiterState = code=>{
    const stack = [];
    let quote = null, escaped = false, lineComment = false, blockComment = false, mismatch = false;
    const pairs = {")":"(", "}":"{", "]":"["};
    for(let i=0; i<code.length; i++){
      const ch = code[i], next = code[i+1];
      if(lineComment){ if(ch === "\n") lineComment = false; continue; }
      if(blockComment){ if(ch === "*" && next === "/"){ blockComment = false; i++; } continue; }
      if(quote){
        if(escaped) escaped = false;
        else if(ch === "\\") escaped = true;
        else if(ch === quote) quote = null;
        continue;
      }
      if(ch === "/" && next === "/"){ lineComment = true; i++; continue; }
      if(ch === "/" && next === "*"){ blockComment = true; i++; continue; }
      if(ch === "'" || ch === '"' || ch === "`"){ quote = ch; continue; }
      if(ch === "(" || ch === "{" || ch === "[") stack.push(ch);
      else if(pairs[ch]){
        if(stack[stack.length-1] === pairs[ch]) stack.pop();
        else mismatch = true;
      }
    }
    return { stack, quote, blockComment, mismatch };
  };
  const repair = code=>{
    let candidate = code;
    try{ parse(candidate); return candidate; }catch(e){}
    if(/\]\s*$/.test(candidate)){
      const withoutTrailingBracket = candidate.replace(/\]\s*$/, "");
      try{ parse(withoutTrailingBracket); return withoutTrailingBracket; }catch(e){}
    }
    const state = delimiterState(candidate);
    if(state.quote || state.blockComment || state.mismatch) return null;
    const closing = { "(":")", "{":"}", "[":"]" };
    candidate += state.stack.slice().reverse().map(ch=>closing[ch]).join("");
    try{ parse(candidate); return candidate; }catch(e){ return null; }
  };
  const shellMarkers = value=>{
    let quote = null, escaped = false;
    const markers = [];
    for(let i=0; i<value.length; i++){
      const ch = value[i];
      if(quote === "'"){ if(ch === "'") quote = null; continue; }
      if(escaped){ escaped = false; continue; }
      if(ch === "\\" && quote !== "'"){ escaped = true; continue; }
      if(quote){ if(ch === quote) quote = null; continue; }
      if(ch === "'" || ch === '"'){ quote = ch; continue; }
      if(ch === "&" || ch === "|") markers.push({ ch, index:i });
    }
    return markers;
  };
  const stripDiagnosticPipes = value=>{
    let out = String(value);
    for(let guard = 0; guard < 20; guard++){
      const markers = shellMarkers(out);
      let changed = false;
      for(let mi = markers.length - 1; mi >= 0; mi--){
        const marker = markers[mi];
        if(marker.ch !== "|" || out[marker.index + 1] === "|" || out[marker.index - 1] === "|") continue;
        let end = out.length;
        for(const next of markers) if(next.index > marker.index){ end = next.index; break; }
        const newline = out.indexOf("\n", marker.index);
        if(newline >= 0 && newline < end) end = newline;
        const segment = out.slice(marker.index + 1, end).trim();
        if(!/^(?:tail|head|cat)\b/i.test(segment)) continue;
        let start = marker.index;
        while(start > 0 && /\s/.test(out[start - 1])) start--;
        out = out.slice(0, start) + out.slice(end);
        changed = true;
        break;
      }
      if(!changed) break;
    }
    return out;
  };
  const fixEphemeralPort = code=>{
    const server = ephemeralServerName(code);
    if(!server) return code;
    let fixed = code.replace(/(\bhttps?\s*\.\s*(?:request|get)\s*\(\s*)\{([^{}]*)\}/g, (all, head, body)=>{
      if(/\bport\s*:/.test(body) || !/\b(?:hostname|host)\s*:/.test(body)) return all;
      return head + "{ port: " + server + ".address().port, " + body + "}";
    });
    const options = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*\{([^{}]*)\}/g;
    let match;
    while((match = options.exec(fixed))){
      if(/\bport\s*:/.test(match[2]) || !/\b(?:hostname|host)\s*:/.test(match[2])) continue;
      const used = new RegExp("\\bhttps?\\s*\\.\\s*(?:request|get)\\s*\\(\\s*" + match[1] + "\\s*(?:,|\\))");
      if(used.test(fixed))
        fixed = fixed.slice(0, match.index) + match[0].replace(match[2], "port: " + server + ".address().port, " + match[2]) + fixed.slice(match.index + match[0].length);
    }
    return fixed;
  };
  const source = stripDiagnosticPipes(normalize(command));
  if(inspect){
    const extracted = nodeEval(source);
    let syntaxError = null;
    if(extracted) try{ parse(extracted.code); }catch(e){ syntaxError = e; }
    const markers = shellMarkers(source);
    const last = markers[markers.length-1];
    const fallback = markers.some((marker,index)=>{
      if(marker.ch !== "|" || source[marker.index+1] !== "|") return false;
      const next = markers.slice(index+1).find(item=>item.index > marker.index+1);
      const shellFallback = source.slice(marker.index+2, next ? next.index : source.length).trim();
      return /^(?:echo\b|true\b|:\s*(?:$|\s))/i.test(shellFallback);
    });
    return {
      code:extracted && extracted.code, syntaxError, fallback,
      background:!!last && last.ch === "&" && source[last.index+1] !== "&" && source.slice(last.index+1).trim() === ""
    };
  }
  const extracted = nodeEval(source);
  if(!extracted) return source;
  const fixed = repair(fixEphemeralPort(extracted.code));
  let out = fixed == null || fixed === extracted.code ? source
    : source.slice(0, extracted.start) + fixed + source.slice(extracted.end);
  let current = nodeEval(out);
  if(current && current.quote && !current.closed && fixed != null){
    out += current.quote;
    current = nodeEval(out);
  }
  if(current && current.closed && current.suffixStart != null){
    const suffix = out.slice(current.suffixStart);
    if(/^\s*(?:\]|\s*\]|\s*["']\s*\])\s*$/.test(suffix))
      out = out.slice(0, current.suffixStart) + suffix.replace(/^\s*["']?\s*\]\s*$/, "");
    else if(/^\s*,\s*(?:["']\s*)?$/.test(suffix))
      out = out.slice(0, current.suffixStart);
  }
  const moduleRequire = /\b(const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*require\s*\(\s*(['"])(\.{1,2}\/(?:src\/)?[^'"]+\.js)\3\s*\)\s*;?/g;
  out = out.replace(moduleRequire, (all, declaration, name, quote, path, offset, source)=>{
    const createServer = new RegExp("\\bhttp\\s*\\.\\s*createServer\\s*\\(\\s*" + name + "\\s*\\)");
    if(!createServer.test(source.slice(offset + all.length))) return all;
    const temporary = /\b_mod\d*\b/.test(source) ? "_mod1" : "_mod";
    return "const " + temporary + " = require(" + quote + path + quote + "); const " + name
      + " = typeof " + temporary + " === 'function' ? " + temporary + " : (" + temporary + ".default || " + temporary + ");";
  });
  return out;
}

export function sanitizeTaskBehavior(task){
  const largeTextSelectors = /^(?:body|html|main|#app|#root|\.container)$/i;
  const fileExtensionMatch = /\b(?:json|csv|pdf|xlsx|txt)\b/i;
  const isFileLinkSelector = selector=>/^a(?:\[[^\]]*href[^\]]*\])/i.test(String(selector || "").trim());
  const trimUrl = value=>String(value || "").replace(/[,.;:!?)'"\]]+$/, "");
  const behavior = task && task.behavior;
  const checks = task && task.behavior && Array.isArray(task.behavior.checks) ? task.behavior.checks : [];
  const fixes = [];
  if(behavior && typeof behavior.url === "string" && trimUrl(behavior.url) !== behavior.url){
    behavior.url = trimUrl(behavior.url);
    fixes.push((task.id || "?") + ":behavior.url tanda baca dipangkas");
  }
  if(behavior && behavior.server && typeof behavior.server.ready === "string"
    && trimUrl(behavior.server.ready) !== behavior.server.ready){
    behavior.server.ready = trimUrl(behavior.server.ready);
    fixes.push((task.id || "?") + ":behavior.server.ready tanda baca dipangkas");
  }
  for(const check of checks){
    if(!check || typeof check !== "object") continue;
    const selector = String(check.selector || "").trim();
    if(check.type === "text" && check.equals != null && largeTextSelectors.test(selector)){
      check.contains = check.equals;
      delete check.equals;
      fixes.push((task.id || "?") + ":text.equals->contains");
    }
    if(check.type === "text" && isFileLinkSelector(selector) && check.matches != null
      && fileExtensionMatch.test(String(check.matches).replace(/\\/g, "")) && !check.contains){
      delete check.matches;
      delete check.equals;
      check.type = "visible";
      fixes.push((task.id || "?") + ":text.matches->visible");
    }
  }
  return fixes;
}

export function sanitizePlanChecks(docs){
  const tasks = docs && docs.tasks && Array.isArray(docs.tasks.tasks) ? docs.tasks.tasks : [];
  const fixes = [];
  const filesOf = task=>Array.isArray(task && task.files_or_areas) ? task.files_or_areas.map(String)
    : (Array.isArray(task && task.files) ? task.files.map(String) : []);
  const textOf = task=>[task && task.title, task && task.description,
    ...(Array.isArray(task && task.acceptance_criteria) ? task.acceptance_criteria : [])].join(" ");
  const isUi = task=>taskUi(task) && task.ui !== false;
  const requiresDownload = task=>/(?:text\/csv|application\/octet-stream|content-disposition|(?:^|\/)export(?:\/|$)|\bdownload\b|\.csv\b)/i
    .test([task && task.title, ...(Array.isArray(task && task.acceptance_criteria) ? task.acceptance_criteria : []),
      task && task.verification, task && task.behavior && task.behavior.url,
      task && task.behavior && task.behavior.server && task.behavior.server.ready].join(" "));
  const serverTemplate = task=>{
    const candidate = tasks.find(item=>item && item !== task
      && item.behavior && typeof item.behavior === "object"
      && item.behavior.server && item.behavior.server.cmd);
    return candidate ? candidate.behavior : null;
  };
  const synthesizedBehavior = task=>{
    const existing = task.behavior && typeof task.behavior === "object" && !Array.isArray(task.behavior)
      ? task.behavior : {};
    const criteria = Array.isArray(task.acceptance_criteria) ? task.acceptance_criteria.join(" ") : "";
    const text = textOf(task) + " " + criteria + " " + filesOf(task).join(" ");
    const explicit = /(https?:\/\/[^\s"'`]+)/i.exec(text);
    const route = /\b(?:route|rute|url|path|halaman)\s*(?:adalah|is|:|=)?\s*(\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]*)/i.exec(text);
    let url = existing.url ? String(existing.url) : "";
    if(!url && explicit) url = explicit[1].replace(/[,.;:!?)'"\]]+$/, "");
    if(!url && route) url = "http://127.0.0.1:8080" + route[1];
    if(!url){
      const html = filesOf(task).map(file=>file.replace(/\\/g, "/")).find(file=>/\.html?$/i.test(file));
      if(html) url = "http://127.0.0.1:8080/" + html.split("/").pop();
    }
    if(!url) url = "http://127.0.0.1:8080/";
    const checks = Array.isArray(existing.checks) && existing.checks.length
      ? existing.checks
      : [{type:"visible", selector:/\b(?:table|tabel|daftar|list|baris|item|produk)\b/i.test(criteria) ? "table" : "body"}];
    const behavior = Object.assign({}, existing, {url, checks});
    const template = serverTemplate(task);
    if(existing.server && existing.server.cmd) behavior.server = existing.server;
    else if(template) behavior.server = Object.assign({}, template.server, {ready:url});
    else {
      const index = tasks.indexOf(task);
      const serverTask = tasks.slice(0, index).find(candidate=>
        filesOf(candidate).some(file=>/(?:^|\/)server\.js$/i.test(file)));
      const file = serverTask && filesOf(serverTask).find(item=>/(?:^|\/)server\.js$/i.test(item));
      if(file) behavior.server = {cmd:"node " + file.replace(/\\/g, "/"), ready:url, timeoutSec:40};
    }
    return behavior;
  };
  for(const task of tasks){
    if(!task || typeof task !== "object") continue;
    if(task.verification != null){
      const clean = sanitizeVerificationCommand(task.verification)
        .replace(/\brequire\s*\(\s*(['"])\/workspace\//gi, "require($1./");
      if(clean !== task.verification){
        task.verification = clean;
        fixes.push((task.id || "?") + ":verification disanitasi");
      }
    }
    const behavior = task.behavior && typeof task.behavior === "object" && !Array.isArray(task.behavior)
      ? task.behavior : null;
    const hasServer = behavior && behavior.server && behavior.server.cmd;
    const nonUiText = [task.title, task.description, ...(Array.isArray(task.acceptance_criteria) ? task.acceptance_criteria : [])].join(" ");
    const hasNonUiEvidence = filesOf(task).length > 0
      || /\b(?:scaffold|fixture|data|model|server|backend|api|database|db|service)\b/i.test(nonUiText);
    if(requiresDownload(task)){
      if(behavior){
        delete task.behavior;
        fixes.push((task.id || "?") + ":behavior endpoint unduhan dibuang");
      }
    }else if(behavior && !isUi(task) && hasNonUiEvidence && !hasServer){
      delete task.behavior;
      fixes.push((task.id || "?") + ":behavior task non-UI dibuang");
    } else if(isUi(task) && (!behavior || !Array.isArray(behavior.checks) || !behavior.checks.length
      || !/^https?:\/\//i.test(String(behavior.url || "")))){
      task.behavior = synthesizedBehavior(task);
      fixes.push((task.id || "?") + ":behavior UI disintesis");
    }
    if(task.behavior) fixes.push(...sanitizeTaskBehavior(task));
  }
  return fixes;
}
