"use client";

import { Fragment, memo, type ReactNode } from "react";
import type { StudioSurfaceTone } from "../workspace/WorkspaceHeader";

interface StudioMarkdownProps {
  content?: string | null;
  surfaceTone?: StudioSurfaceTone;
  isDay?: boolean;
  className?: string;
}

/**
 * Lightweight, Ponytail-compliant, XSS-safe Markdown renderer (zero extra npm packages,
 * zero dangerouslySetInnerHTML). Renders headings (##..####), paragraphs, horizontal rules,
 * bullet & numbered lists (with 1-level nesting), blockquotes, fenced code blocks,
 * and inline **bold**, *italic*, and `code`.
 */
function renderInline(text: string, isDay: boolean): ReactNode[] {
  const nodes: ReactNode[] = [];
  // Match inline formatting and Markdown links with absolute HTTP(S) destinations.
  const tokenRe =
    /(`[^`\n]+`|\*\*(?:`[^`\n]+`|[^*\n]|\*(?!\*))+?\*\*|\*(?!\s)[^*\n]+?(?<!\s)\*|\[([^\]\n]+)\]\((https?:\/\/[^\s()]+)\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (match[3]) {
      nodes.push(
        <a key={`link-${keyIdx++}`} href={match[3]} className="underline underline-offset-2">
          {match[2]}
        </a>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={`c-${keyIdx++}`}
          className={`rounded px-1.5 py-0.5 font-mono text-[0.9em] ${
            isDay
              ? "border border-[#0f172a]/10 bg-slate-100 text-[#0f172a]"
              : "border border-white/12 bg-white/[0.08] text-slate-200"
          }`}
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong
          key={`b-${keyIdx++}`}
          className={`font-semibold ${isDay ? "text-[#0f172a]" : "text-white"}`}
        >
          {renderInline(token.slice(2, -2), isDay)}
        </strong>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(
        <em key={`i-${keyIdx++}`} className="italic">
          {renderInline(token.slice(1, -1), isDay)}
        </em>
      );
    } else {
      nodes.push(token);
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes.length ? nodes : [text];
}

interface ListEntry {
  text: string;
  children: string[];
}

export const StudioMarkdown = memo(function StudioMarkdown({
  content,
  surfaceTone,
  isDay: isDayProp,
  className = ""
}: StudioMarkdownProps) {
  const raw = String(content || "").trim();
  if (!raw) return null;

  const isDay = isDayProp !== undefined ? isDayProp : surfaceTone === "day";
  const lines = raw.replace(/\r\n/g, "\n").split("\n");

  const blocks: ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block ```...```
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // consume closing fence
      blocks.push(
        <div
          key={`code-${blockKey++}`}
          className={`my-2 overflow-hidden rounded-xl border ${
            isDay ? "border-slate-200 bg-[#0f172a]" : "border-white/10 bg-[#07090f]"
          }`}
        >
          {lang && (
            <div className="border-b border-white/10 px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-slate-400">
              {lang}
            </div>
          )}
          <pre className="overflow-x-auto p-3 font-mono text-[11.5px] leading-relaxed text-slate-200">
            <code>{codeLines.join("\n")}</code>
          </pre>
        </div>
      );
      continue;
    }

    // Horizontal rule --- or ***
    if (/^(?:[-*_]\s*){3,}$/.test(trimmed)) {
      blocks.push(
        <hr
          key={`hr-${blockKey++}`}
          className={`my-3 border-t ${isDay ? "border-[#0f172a]/10" : "border-white/10"}`}
        />
      );
      i++;
      continue;
    }

    // Headings #..######
    const headingMatch = /^(#{1,6})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2].replace(/\s+#+\s*$/, "").trim();
      if (level <= 2) {
        blocks.push(
          <h3
            key={`h-${blockKey++}`}
            className={`mt-3 first:mt-0 text-[14px] font-bold tracking-tight ${
              isDay ? "text-[#0f172a]" : "text-white"
            }`}
          >
            {renderInline(headingText, isDay)}
          </h3>
        );
      } else if (level === 3) {
        blocks.push(
          <h4
            key={`h-${blockKey++}`}
            className={`mt-2.5 first:mt-0 text-[13px] font-semibold tracking-tight ${
              isDay ? "text-[#0f172a]" : "text-slate-100"
            }`}
          >
            {renderInline(headingText, isDay)}
          </h4>
        );
      } else {
        blocks.push(
          <h5
            key={`h-${blockKey++}`}
            className={`mt-2 first:mt-0 font-mono text-[11.5px] font-semibold uppercase tracking-wide ${
              isDay ? "text-slate-700" : "text-slate-300"
            }`}
          >
            {renderInline(headingText, isDay)}
          </h5>
        );
      }
      i++;
      continue;
    }

    // Blockquote / Callout > ...
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      blocks.push(
        <blockquote
          key={`q-${blockKey++}`}
          className={`my-2 rounded-r-xl border-l-2 px-3.5 py-2 text-[12.5px] leading-relaxed ${
            isDay
              ? "border-[#2563eb] bg-blue-50/70 text-[#1e293b]"
              : "border-sky-400/60 bg-sky-500/[0.08] text-slate-200"
          }`}
        >
          {quoteLines.map((ql, qIdx) => (
            <p key={qIdx} className={qIdx > 0 ? "mt-1" : ""}>
              {renderInline(ql, isDay)}
            </p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Bullet list (- / *) with 1-level indentation
    if (/^\s*[-*]\s+/.test(line)) {
      const items: ListEntry[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        const cur = lines[i];
        const indentMatch = /^(\s*)[-*]\s+(.*)$/.exec(cur);
        if (!indentMatch) break;
        const spaces = indentMatch[1].length;
        const body = indentMatch[2].trim();
        if (spaces >= 2 && items.length > 0) {
          items[items.length - 1].children.push(body);
        } else {
          items.push({ text: body, children: [] });
        }
        i++;
      }
      blocks.push(
        <ul key={`ul-${blockKey++}`} className="my-1.5 space-y-1.5">
          {items.map((item, idx) => (
            <li
              key={idx}
              className={`text-[12.5px] leading-relaxed ${
                isDay ? "text-[#334155]" : "text-slate-300"
              }`}
            >
              <div className="flex items-start gap-2">
                <span
                  aria-hidden="true"
                  className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${
                    isDay ? "bg-[#2563eb]" : "bg-sky-400"
                  }`}
                />
                <span className="min-w-0 flex-1">{renderInline(item.text, isDay)}</span>
              </div>
              {item.children.length > 0 && (
                <ul className="mt-1 space-y-1 pl-5">
                  {item.children.map((sub, sIdx) => (
                    <li
                      key={sIdx}
                      className={`flex items-start gap-2 text-[12px] leading-relaxed ${
                        isDay ? "text-[#475569]" : "text-slate-400"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`mt-2 h-1 w-1 shrink-0 rounded-full ${
                          isDay ? "bg-slate-400" : "bg-slate-500"
                        }`}
                      />
                      <span className="min-w-0 flex-1">{renderInline(sub, isDay)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Numbered list (1. ) with 1-level nested bullets or sub-numbers
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: ListEntry[] = [];
      while (
        i < lines.length &&
        (/^\s*\d+\.\s+/.test(lines[i]) || (/^\s{2,}[-*]\s+/.test(lines[i]) && items.length > 0))
      ) {
        const cur = lines[i];
        const subBullet = /^\s{2,}[-*]\s+(.*)$/.exec(cur);
        if (subBullet && items.length > 0) {
          items[items.length - 1].children.push(subBullet[1].trim());
          i++;
          continue;
        }
        const numMatch = /^(\s*)\d+\.\s+(.*)$/.exec(cur);
        if (!numMatch) break;
        const spaces = numMatch[1].length;
        const body = numMatch[2].trim();
        if (spaces >= 2 && items.length > 0) {
          items[items.length - 1].children.push(body);
        } else {
          items.push({ text: body, children: [] });
        }
        i++;
      }
      blocks.push(
        <ol key={`ol-${blockKey++}`} className="my-1.5 space-y-1.5">
          {items.map((item, idx) => (
            <li
              key={idx}
              className={`text-[12.5px] leading-relaxed ${
                isDay ? "text-[#334155]" : "text-slate-300"
              }`}
            >
              <div className="flex items-start gap-2">
                <span
                  className={`mt-0.5 inline-flex h-4 min-w-[18px] shrink-0 items-center justify-center rounded font-mono text-[10px] font-bold ${
                    isDay
                      ? "bg-[#f1f5f9] text-slate-700"
                      : "bg-white/[0.08] text-slate-300"
                  }`}
                >
                  {idx + 1}
                </span>
                <span className="min-w-0 flex-1">{renderInline(item.text, isDay)}</span>
              </div>
              {item.children.length > 0 && (
                <ul className="mt-1 space-y-1 pl-6">
                  {item.children.map((sub, sIdx) => (
                    <li
                      key={sIdx}
                      className={`flex items-start gap-2 text-[12px] leading-relaxed ${
                        isDay ? "text-[#475569]" : "text-slate-400"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`mt-2 h-1 w-1 shrink-0 rounded-full ${
                          isDay ? "bg-slate-400" : "bg-slate-500"
                        }`}
                      />
                      <span className="min-w-0 flex-1">{renderInline(sub, isDay)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Standard paragraph (collect contiguous plain lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !lines[i].trim().startsWith("```") &&
      !lines[i].trim().startsWith(">") &&
      !/^#{1,6}\s+/.test(lines[i].trim()) &&
      !/^(?:[-*_]\s*){3,}$/.test(lines[i].trim()) &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push(
        <p
          key={`p-${blockKey++}`}
          className={`text-[12.5px] leading-relaxed ${
            isDay ? "text-[#334155]" : "text-slate-300"
          }`}
        >
          {paraLines.map((pl, pIdx) => (
            <Fragment key={pIdx}>
              {pIdx > 0 && " "}
              {renderInline(pl, isDay)}
            </Fragment>
          ))}
        </p>
      );
    } else {
      i++;
    }
  }

  return <div className={`space-y-2 ${className}`}>{blocks}</div>;
});
