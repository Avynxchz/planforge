/**
 * Pure client- and server-safe defense-in-depth sanitizer for rendered Mermaid SVG strings.
 * Strips dangerous tags, inline event handlers (including slash-delimited variants), and
 * javascript:/vbscript:/data:text/html URI payloads iteratively until stable.
 */
export function sanitizeSvgMarkup(svg: string): string {
  let out = String(svg || "");
  for (let pass = 0; pass < 5; pass++) {
    const prev = out;
    out = out
      .replace(/<(script|iframe|object|embed|applet|meta|base|link)\b[\s\S]*?<\/\1>/gi, "")
      .replace(/<(script|iframe|object|embed|applet|meta|base|link)\b[^>]*\/?>/gi, "")
      .replace(/([\s/])on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "$1")
      .replace(
        /((?:xlink:)?href|src|action|formaction)\s*=\s*(?:"\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^"]*"|'\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^']*')/gi,
        '$1=""'
      )
      .replace(/(?:javascript|vbscript)\s*:/gi, "")
      .replace(/data\s*:\s*text\/html/gi, "");
    if (out === prev) break;
  }
  return out;
}
