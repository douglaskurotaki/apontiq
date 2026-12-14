import { messagesFor, type Language } from "../i18n/language.ts";
import type { ScanReport } from "./aggregate.ts";
import { renderMarkdown } from "./markdown.ts";

/** `--out` with one of these extensions gets the HTML page instead of markdown. */
export function isHtmlFile(file: string): boolean {
  return /\.html?$/i.test(file);
}

// The page goes to people outside the terminal, often by email or chat: nothing
// in it may load from the network (no url(), @import, fonts, images or scripts).
const STYLE = [
  ":root{color-scheme:light dark;--muted:#59636e;--line:#d1d9e0;--soft:#f6f8fa;--link:#0969da}",
  "@media (prefers-color-scheme:dark){:root{--muted:#9198a1;--line:#3d444d;--soft:#151b23;--link:#4493f8}}",
  'body{margin:0;font:15px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:CanvasText;background:Canvas}',
  "main,footer{max-width:72rem;margin:0 auto;padding:2rem 1.25rem}",
  "footer{padding-top:0;color:var(--muted);font-size:.85rem}",
  "h1{font-size:1.6rem;margin:0 0 .5rem}",
  "h2{font-size:1.2rem;margin:2.25rem 0 .75rem;padding-bottom:.3rem;border-bottom:1px solid var(--line)}",
  "a{color:var(--link)}",
  "code{font:.88em ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;padding:.1em .3em;border-radius:4px;background:var(--soft)}",
  "pre{overflow-x:auto;padding:.75em 1em;border-radius:6px;background:var(--soft)}",
  "pre code{padding:0;background:none}",
  ".table{overflow-x:auto}",
  "table{border-collapse:collapse;margin:.5rem 0 1rem;font-variant-numeric:tabular-nums}",
  "th,td{border:1px solid var(--line);padding:.35rem .6rem;text-align:left;vertical-align:top}",
  "th{background:var(--soft);font-weight:600}",
  "td.num{text-align:right;white-space:nowrap}",
  "em{color:var(--muted)}",
].join("\n");

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ENTITIES[char]!);
}

/** The inline markdown the report writes: code spans, links and bold. Everything else is escaped text. */
function inline(text: string): string {
  const codes: string[] = [];
  // NUL marks where a code span goes back, so the text itself must not carry one.
  const withoutCode = escapeHtml(text.replaceAll("\0", "")).replace(/`([^`]+)`/g, (_match, code: string) => {
    codes.push(`<code>${code}</code>`);
    return `\0${codes.length - 1}\0`;
  });
  return withoutCode
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\0(\d+)\0/g, (_match, index: string) => codes[Number(index)]!);
}

/** A heading as `<title>` text: the markdown marks go, the words stay. */
function plainText(text: string): string {
  return escapeHtml(text.replace(/\[([^\]]+)\]\([^)\s]+\)/g, "$1").replace(/\*\*|`/g, ""));
}

/** The report writes notes as a whole line in italics, `_like this_`. */
function block(text: string): string {
  const note = /^_([^]+)_$/.exec(text);
  return note ? `<em>${inline(note[1]!)}</em>` : inline(text);
}

/** A `\|` is a pipe inside the cell, even in code, as in GitHub's tables. */
function cells(row: string): string[] {
  return row
    .trim()
    .replace(/^\|/, "")
    .replace(/(?<!\\)\|$/, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replaceAll("\\|", "|"));
}

const SEPARATOR = /^\|(\s*:?-+:?\s*\|)+$/;
const NUMERIC = /^(\d[\d.,]*[%×]?|—)$/;

function table(rows: readonly string[]): string {
  const hasHeader = rows.length > 1 && SEPARATOR.test(rows[1]!.trim());
  const header = hasHeader ? cells(rows[0]!) : [];
  const body = hasHeader ? rows.slice(2) : rows;
  const out = ['<div class="table"><table>'];
  // A header with no text (`| | |`) is a key-value table: it has no column names to show.
  if (header.some((cell) => cell !== "")) out.push(`<thead><tr>${header.map((cell) => `<th>${inline(cell)}</th>`).join("")}</tr></thead>`);
  out.push("<tbody>");
  for (const row of body) {
    const tds = cells(row).map((cell) => (NUMERIC.test(cell) ? `<td class="num">${inline(cell)}</td>` : `<td>${inline(cell)}</td>`));
    out.push(`<tr>${tds.join("")}</tr>`);
  }
  out.push("</tbody>", "</table></div>");
  return out.join("\n");
}

const HEADING = /^(#{1,3}) (.+)$/;

const FENCE = "```";

function startsBlock(line: string): boolean {
  return HEADING.test(line) || line.startsWith("|") || line.startsWith("- ") || line.startsWith(FENCE);
}

/** A whole HTML page from the markdown subset the reports write: headings, tables, lists, fenced code and paragraphs. */
export function markdownToHtml(markdown: string, options: { language: Language; footer?: string }): string {
  const lines = markdown.split("\n");
  const body: string[] = [];
  let title = "";
  let index = 0;
  const take = (accepts: (line: string) => boolean): string[] => {
    const taken: string[] = [];
    while (index < lines.length && accepts(lines[index]!)) taken.push(lines[index++]!);
    return taken;
  };

  while (index < lines.length) {
    const line = lines[index]!;
    const heading = HEADING.exec(line);
    if (line.trim() === "") {
      index += 1;
    } else if (heading) {
      const level = heading[1]!.length;
      if (level === 1 && title === "") title = plainText(heading[2]!);
      body.push(`<h${level}>${inline(heading[2]!)}</h${level}>`);
      index += 1;
    } else if (line.startsWith(FENCE)) {
      index += 1;
      // A fence holds text to copy as it is, front matter included: escaped, never formatted.
      const code = take((next) => !next.startsWith(FENCE));
      index += 1;
      body.push(`<pre><code>${escapeHtml(code.join("\n"))}</code></pre>`);
    } else if (line.startsWith("|")) {
      body.push(table(take((next) => next.startsWith("|"))));
    } else if (line.startsWith("- ")) {
      const items = take((next) => next.startsWith("- ")).map((item) => `<li>${block(item.slice(2))}</li>`);
      body.push(["<ul>", ...items, "</ul>"].join("\n"));
    } else {
      body.push(`<p>${block(take((next) => next.trim() !== "" && !startsBlock(next)).join("\n"))}</p>`);
    }
  }

  return [
    "<!doctype html>",
    `<html lang="${options.language}">`,
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${title}</title>`,
    `<style>\n${STYLE}\n</style>`,
    "</head>",
    "<body>",
    "<main>",
    ...body,
    "</main>",
    ...(options.footer === undefined ? [] : [`<footer>${inline(options.footer)}</footer>`]),
    "</body>",
    "</html>",
    "",
  ].join("\n");
}

/** The `scan` report as a page that needs nothing but itself: what `--out report.html` writes. */
export function renderScanHtml(report: ScanReport, language: Language): string {
  return markdownToHtml(renderMarkdown(report, language), { language, footer: messagesFor(language).report.generatedBy });
}
