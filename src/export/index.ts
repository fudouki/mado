import { invoke } from "@tauri-apps/api/core";
import { create } from "zustand";
import { save } from "@tauri-apps/plugin-dialog";
import { useDocs, type Doc } from "../app/store/docs";
import { PDF_MARGINS, useSettings, type PdfOptions } from "../app/store/settings";
import { useUi } from "../app/store/ui";
import { prepareRenderer, renderMarkdown } from "../render/markdown";
import { dirname } from "../lib/files";
import { renderMermaid } from "../render/diagrams";
import { translate, type Key } from "../i18n";
import { IS_MAC } from "../lib/platform";

import type { TextFormat } from "./formats";

export type ExportFormat = "pdf" | "html" | "docx" | "html-plain" | "md" | "txt" | "epub" | TextFormat;

export interface FormatMeta {
  id: ExportFormat;
  label: string;
  ext: string;
  other?: boolean;
}

export const EXPORT_FORMATS: FormatMeta[] = [
  { id: "pdf", label: "PDF", ext: "pdf" },
  { id: "html", label: "HTML", ext: "html" },
  { id: "docx", label: "Word", ext: "docx" },
  { id: "html-plain", label: "HTML (without styles)", ext: "html" },
  { id: "md", label: "Markdown", ext: "md" },
  { id: "txt", label: "Plain text", ext: "txt" },
  { id: "epub", label: "EPUB", ext: "epub", other: true },
  { id: "latex", label: "LaTeX", ext: "tex", other: true },
  { id: "rst", label: "reStructuredText", ext: "rst", other: true },
  { id: "asciidoc", label: "AsciiDoc", ext: "adoc", other: true },
  { id: "rtf", label: "RTF", ext: "rtf", other: true },
  { id: "mediawiki", label: "MediaWiki", ext: "wiki", other: true },
  { id: "textile", label: "Textile", ext: "textile", other: true },
  { id: "djot", label: "Djot", ext: "dj", other: true },
  { id: "opml", label: "OPML (outline)", ext: "opml", other: true },
];

const TEXT_FORMATS: readonly ExportFormat[] = ["latex", "rst", "asciidoc", "rtf", "mediawiki", "textile", "djot", "opml"];

const escapeHtml = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

const stem = (name: string) => name.replace(/\.(md|markdown|txt)$/i, "");

async function bodyHtml(doc: Doc, { mathml = false } = {}): Promise<string> {
  const live = document.querySelector(".pane-scroll .prose");
  if (live && !mathml) {
    const copy = live.cloneNode(true) as HTMLElement;
    const boxes = live.querySelectorAll<HTMLInputElement>("input[data-task]");
    copy.querySelectorAll<HTMLInputElement>("input[data-task]").forEach((box, i) => {
      box.toggleAttribute("checked", boxes[i].checked);
      box.disabled = true;
      delete box.dataset.task;
    });
    return copy.innerHTML;
  }
  await prepareRenderer(doc.content);
  const host = document.createElement("div");
  host.dataset.theme = "light";
  host.style.cssText = "position:fixed;left:-10000px;top:0;width:900px;visibility:hidden";
  host.innerHTML = renderMarkdown(doc.content, doc.path ? dirname(doc.path) : null, { mathml }).html;
  document.body.append(host);
  try {
    await renderMermaid(host);
    return host.innerHTML;
  } finally {
    host.remove();
  }
}

function inlineCss(keepFonts = false): string {
  const out: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      for (const rule of Array.from(sheet.cssRules)) {
        if (keepFonts || !(rule instanceof CSSFontFaceRule)) out.push(rule.cssText);
      }
    } catch {
    }
  }
  return out.join("\n");
}

async function standaloneHtml(doc: Doc, styled: boolean): Promise<string> {
  const title = escapeHtml(stem(doc.name));
  const body = await bodyHtml(doc);
  if (!styled) {
    return `<!doctype html>\n<html><head><meta charset="utf-8"><title>${title}</title></head>\n<body>\n${body}\n</body></html>\n`;
  }
  const root = document.documentElement;
  const attrs = [
    `data-theme="${root.dataset.theme ?? "light"}"`,
    `data-theme-base="${root.dataset.themeBase ?? "light"}"`,
    root.dataset.customTheme === "" ? "data-custom-theme" : "",
    root.dataset.mdFont ? `data-md-font="${root.dataset.mdFont}"` : "",
  ].join(" ");
  return `<!doctype html>
<html ${attrs}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
${inlineCss()}
body { overflow: auto; }
.export-doc { max-width: var(--md-content-max-width, 800px); margin: 0 auto; padding: 48px 32px 96px; }
.code-copy { display: none; }
</style>
</head>
<body>
<main class="export-doc"><article class="prose">
${body}
</article></main>
</body>
</html>
`;
}

function plainText(doc: Doc): string {
  const el = document.createElement("div");
  el.innerHTML = renderMarkdown(doc.content, null).html;
  el.querySelectorAll(".code-head, .frontmatter-box, .sr-only").forEach((n) => n.remove());
  return (el.innerText || el.textContent || "").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

async function pdfHtml(doc: Doc, opts: PdfOptions, body: string): Promise<string> {
  const root = document.documentElement;
  const font = root.dataset.mdFont ? ` data-md-font="${root.dataset.mdFont}"` : "";
  const pad = !opts.paginated && IS_MAC ? `${PDF_MARGINS[opts.margin]}in` : "0";
  return `<!doctype html>
<html data-theme="light" data-theme-base="light"${font} data-code-wrap="on">
<head>
<meta charset="utf-8">
<title>${escapeHtml(stem(doc.name))}</title>
<style>
${inlineCss(true)}
html, body { height: auto; overflow: visible; background: #fff; }
.pdf-doc { padding: ${pad}; }
.code-copy, .code-wrap { display: none !important; }
.prose pre, .prose .code-block, .prose table, .prose img, .prose .mermaid-block, .prose .katex-display { break-inside: avoid; }
.prose h1, .prose h2, .prose h3, .prose h4 { break-after: avoid; }
</style>
</head>
<body><main class="pdf-doc"><article class="prose">
${body}
</article></main></body>
</html>
`;
}

const PAPER_WIDTH_PT = { a4: 595.28, letter: 612, legal: 612 } as const;
const PAPER_HEIGHT_PT = { a4: 841.89, letter: 792, legal: 1008 } as const;

function measureContentHeight(bodyHtml: string, opts: PdfOptions): number {
  const marginPt = PDF_MARGINS[opts.margin] * 72;
  const pageWidthPt = opts.landscape ? PAPER_HEIGHT_PT[opts.paper] : PAPER_WIDTH_PT[opts.paper];
  const widthPx = ((pageWidthPt - 2 * marginPt) * 96) / 72;
  const host = document.createElement("div");
  host.style.cssText = `position:fixed;left:-20000px;top:0;width:${widthPx}px;visibility:hidden`;
  host.innerHTML = `<article class="prose">${bodyHtml}</article>`;
  document.body.append(host);
  const height = host.scrollHeight;
  host.remove();
  return Math.ceil(height * 1.04 + 32);
}

export async function exportPdf(doc: Doc, opts: PdfOptions): Promise<string | null> {
  const base = doc.path ? doc.path.replace(/\.[^./\\]+$/, "") : stem(doc.name);
  const outputPath = await save({
    defaultPath: `${base}.pdf`,
    filters: [{ name: "PDF", extensions: ["pdf"] }],
  });
  if (!outputPath) return null;
  const body = await bodyHtml(doc);
  await invoke("export_pdf", {
    req: {
      html: await pdfHtml(doc, opts, body),
      contentHeightPx: opts.paginated ? 0 : measureContentHeight(body, opts),
      outputPath,
      paper: opts.paper,
      landscape: opts.landscape,
      paginated: opts.paginated,
      marginInches: PDF_MARGINS[opts.margin],
    },
  });
  return outputPath;
}

export async function exportDoc(
  doc: Doc,
  format: ExportFormat,
  targetPath?: string,
): Promise<string | null> {
  if (format === "pdf") return exportPdf(doc, useSettings.getState().pdf);
  const meta = EXPORT_FORMATS.find((f) => f.id === format)!;
  const base = doc.path ? doc.path.replace(/\.[^./\\]+$/, "") : stem(doc.name);
  const path =
    targetPath ??
    (await save({
      defaultPath: `${base}${format === "html-plain" ? "-plain" : ""}.${meta.ext}`,
      filters: [{ name: meta.label, extensions: [meta.ext] }],
    }));
  if (!path) return null;

  if (format === "epub") {
    const { buildEpub } = await import("./epub");
    const { headings } = renderMarkdown(doc.content, null);
    const bytes = await buildEpub({
      title: stem(doc.name),
      html: await bodyHtml(doc, { mathml: true }),
      headings,
      language: navigator.language.split("-")[0] || "en",
    });
    await invoke("write_binary_file", bytes, { headers: { path: encodeURIComponent(path) } });
    return path;
  }

  if (TEXT_FORMATS.includes(format)) {
    const { convertMarkdown } = await import("./formats");
    await invoke("write_text_file", { path, contents: convertMarkdown(doc.content, format as TextFormat, stem(doc.name)) });
    return path;
  }

  if (format === "docx") {
    const { markdownToDocx } = await import("./docx");
    const bytes = await markdownToDocx(
      doc.content,
      doc.path ? dirname(doc.path) : null,
      document.documentElement.dataset.mdFont,
    );
    await invoke("write_binary_file", bytes, { headers: { path: encodeURIComponent(path) } });
    return path;
  }

  const contents =
    format === "html"
      ? await standaloneHtml(doc, true)
      : format === "html-plain"
        ? await standaloneHtml(doc, false)
        : format === "md"
          ? doc.content
          : plainText(doc);
  await invoke("write_text_file", { path, contents });
  return path;
}

const basename = (p: string) => p.split(/[\\/]/).pop() ?? p;

interface LastExport {
  format: ExportFormat;
  path: string;
}

const useExports = create<{ last: Record<string, LastExport> }>()(() => ({ last: {} }));

export const useLastExport = (docId: string | undefined) =>
  useExports((s) => (docId ? s.last[docId] : undefined));

export async function runExport(format: ExportFormat) {
  const { docs, activeId } = useDocs.getState();
  const doc = docs.find((d) => d.id === activeId);
  if (!doc) return;
  const { toast } = useUi.getState();
  if (format === "pdf") {
    useUi.getState().setPdfDialogOpen(true);
    return;
  }
  const label = translate(`format.${format}` as Key);
  try {
    const path = await exportDoc(doc, format);
    if (path) {
      useExports.setState((s) => ({ last: { ...s.last, [doc.id]: { format, path } } }));
      toast(translate("toast.exported", { format: label, name: basename(path) }));
    }
  } catch (err) {
    toast(translate("toast.exportFailed", { format: label, error: String(err) }));
  }
}

export async function runExportAgain() {
  const { docs, activeId } = useDocs.getState();
  const doc = docs.find((d) => d.id === activeId);
  const { toast } = useUi.getState();
  const last = doc && useExports.getState().last[doc.id];
  if (!doc || !last) {
    toast(translate("toast.nothingToExportAgain"));
    return;
  }
  try {
    await exportDoc(doc, last.format, last.path);
    toast(translate("toast.updated", { name: basename(last.path) }));
  } catch (err) {
    toast(translate("toast.exportAgainFailed", { error: String(err) }));
  }
}
