import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkFrontmatter from "remark-frontmatter";
import type {
  Blockquote,
  Code,
  FootnoteDefinition,
  Heading,
  List,
  ListItem,
  Nodes,
  PhrasingContent,
  Root,
  RootContent,
  Table,
} from "mdast";

export type TextFormat = "latex" | "rst" | "asciidoc" | "mediawiki" | "textile" | "djot" | "rtf" | "opml";

export function parseMarkdown(source: string): Root {
  return unified().use(remarkParse).use(remarkFrontmatter, ["yaml"]).use(remarkGfm).use(remarkMath).parse(source) as Root;
}

export function plain(node: Nodes): string {
  if ("value" in node && typeof node.value === "string" && node.type !== "yaml" && node.type !== "html") return node.value;
  if ("alt" in node && node.type === "image") return node.alt ?? "";
  if ("children" in node) return (node.children as Nodes[]).map(plain).join("");
  return "";
}

const ALERT_RE = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i;

function takeAlert(node: Blockquote): string | null {
  const first = node.children[0];
  if (first?.type !== "paragraph" || first.children[0]?.type !== "text") return null;
  const m = ALERT_RE.exec(first.children[0].value);
  if (!m) return null;
  first.children[0] = { ...first.children[0], value: first.children[0].value.slice(m[0].length).replace(/^\n/, "") };
  if (!first.children[0].value) first.children.shift();
  if (first.children.length === 0) node.children.shift();
  return m[1].toLowerCase();
}

const indent = (text: string, pad: string) =>
  text
    .split("\n")
    .map((l) => (l ? pad + l : l))
    .join("\n");

abstract class Writer {
  protected footnotes = new Map<string, FootnoteDefinition>();

  render(tree: Root): string {
    for (const n of tree.children) if (n.type === "footnoteDefinition") this.footnotes.set(n.identifier, n);
    const body = this.blocks(tree.children.filter((n) => n.type !== "yaml" && n.type !== "footnoteDefinition"));
    return this.wrap(body).replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
  }

  protected wrap(body: string): string {
    return body;
  }

  protected blocks(nodes: RootContent[]): string {
    return nodes
      .map((n) => this.block(n))
      .filter((s) => s !== "")
      .join("\n\n");
  }

  protected inlines(nodes: PhrasingContent[]): string {
    return nodes.map((n) => this.inline(n)).join("");
  }

  protected block(node: RootContent): string {
    switch (node.type) {
      case "heading": return this.heading(node);
      case "paragraph": return this.inlines(node.children);
      case "blockquote": {
        const alert = takeAlert(node);
        return alert ? this.alert(alert, node) : this.quote(node);
      }
      case "list": return this.list(node, 0);
      case "code": return this.code(node);
      case "math": return this.mathBlock(node.value);
      case "table": return this.table(node);
      case "thematicBreak": return this.rule();
      case "html": return this.html(node.value);
      default: return "";
    }
  }

  protected inline(node: PhrasingContent): string {
    switch (node.type) {
      case "text": return this.text(node.value);
      case "strong": return this.strong(this.inlines(node.children));
      case "emphasis": return this.emphasis(this.inlines(node.children));
      case "delete": return this.strike(this.inlines(node.children));
      case "inlineCode": return this.inlineCode(node.value);
      case "inlineMath": return this.inlineMath(node.value);
      case "break": return this.hardBreak();
      case "link": return this.link(node.url, this.inlines(node.children));
      case "image": return this.image(node.url, node.alt ?? "");
      case "footnoteReference": return this.footnoteRef(node.identifier);
      case "html": return "";
      default: return "children" in node ? this.inlines(node.children as PhrasingContent[]) : "";
    }
  }

  protected footnoteText(id: string): string {
    const def = this.footnotes.get(id);
    if (!def) return "";
    return def.children
      .map((c) => (c.type === "paragraph" ? this.inlines(c.children) : plain(c)))
      .join(" ");
  }

  protected html(value: string): string {
    return value.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, "").trim();
  }

  protected list(node: List, depth: number): string {
    return node.children
      .map((item, i) => this.listItem(item, node.ordered ?? false, (node.start ?? 1) + i, depth))
      .join("\n");
  }

  protected itemParts(item: ListItem, depth: number): { head: string; rest: string[] } {
    const [first, ...others] = item.children;
    const head = first?.type === "paragraph" ? this.inlines(first.children) : first ? this.block(first) : "";
    const rest = others.map((c) => (c.type === "list" ? this.list(c, depth + 1) : this.block(c)));
    return { head, rest };
  }

  protected abstract heading(node: Heading): string;
  protected abstract quote(node: Blockquote): string;
  protected abstract alert(kind: string, node: Blockquote): string;
  protected abstract listItem(item: ListItem, ordered: boolean, n: number, depth: number): string;
  protected abstract code(node: Code): string;
  protected abstract mathBlock(tex: string): string;
  protected abstract table(node: Table): string;
  protected abstract rule(): string;
  protected abstract text(s: string): string;
  protected abstract strong(s: string): string;
  protected abstract emphasis(s: string): string;
  protected abstract strike(s: string): string;
  protected abstract inlineCode(s: string): string;
  protected abstract inlineMath(tex: string): string;
  protected abstract hardBreak(): string;
  protected abstract link(url: string, text: string): string;
  protected abstract image(url: string, alt: string): string;
  protected abstract footnoteRef(id: string): string;
}

const cells = (t: Table) => t.children.map((row) => row.children.map((c) => c.children));
const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

const LISTINGS_LANGS: Record<string, string> = {
  python: "Python", py: "Python", java: "Java", c: "C", "c++": "C++", cpp: "C++",
  bash: "bash", sh: "sh", shell: "bash", sql: "SQL", ruby: "Ruby", rb: "Ruby",
  html: "HTML", xml: "XML", php: "PHP", perl: "Perl", r: "R", haskell: "Haskell",
  lisp: "Lisp", matlab: "Matlab", tex: "TeX", latex: "TeX", go: "Go",
};

class LatexWriter extends Writer {
  protected wrap(body: string) {
    return `% Generated by mado. Compile with xelatex or lualatex for full Unicode (emoji, CJK).
\\documentclass[11pt]{article}
\\usepackage{iftex}
\\ifPDFTeX
  \\usepackage[utf8]{inputenc}
  \\usepackage[T1]{fontenc}
\\else
  \\usepackage{fontspec}
\\fi
\\usepackage{amsmath,amssymb,graphicx,hyperref,listings,xcolor}
\\usepackage[normalem]{ulem}
\\lstset{basicstyle=\\ttfamily\\small,breaklines=true,frame=single,rulecolor=\\color{lightgray}}
\\setlength{\\parindent}{0pt}
\\setlength{\\parskip}{0.6em}

\\begin{document}

${body}

\\end{document}`;
  }
  protected heading(n: Heading) {
    const cmd = ["section", "subsection", "subsubsection", "paragraph", "subparagraph", "subparagraph"][n.depth - 1];
    return `\\${cmd}*{${this.inlines(n.children)}}`;
  }
  protected quote(n: Blockquote) {
    return `\\begin{quote}\n${this.blocks(n.children)}\n\\end{quote}`;
  }
  protected alert(kind: string, n: Blockquote) {
    return `\\begin{quote}\n\\textbf{${capital(kind)}.} ${this.blocks(n.children)}\n\\end{quote}`;
  }
  protected list(n: List, depth: number) {
    const env = n.ordered ? "enumerate" : "itemize";
    return `\\begin{${env}}\n${super.list(n, depth)}\n\\end{${env}}`;
  }
  protected listItem(item: ListItem, _o: boolean, _n: number, depth: number) {
    const { head, rest } = this.itemParts(item, depth);
    const box = item.checked == null ? "" : item.checked ? "[$\\boxtimes$] " : "[$\\square$] ";
    return `  \\item ${box}${[head, ...rest].join("\n\n")}`;
  }
  protected code(n: Code) {
    const known = LISTINGS_LANGS[(n.lang ?? "").toLowerCase()];
    const lang = known ? `[language={${known}}]` : "";
    return `\\begin{lstlisting}${lang}\n${n.value}\n\\end{lstlisting}`;
  }
  protected mathBlock(tex: string) {
    return `\\[\n${tex}\n\\]`;
  }
  protected table(t: Table) {
    const spec = (t.align ?? []).map((a) => (a === "center" ? "c" : a === "right" ? "r" : "l")).join("|") || "l";
    const rows = cells(t).map((r, i) => r.map((c) => (i === 0 ? `\\textbf{${this.inlines(c)}}` : this.inlines(c))).join(" & ") + " \\\\");
    return `\\begin{center}\n\\begin{tabular}{|${spec}|}\n\\hline\n${rows[0]}\n\\hline\n${rows.slice(1).join("\n")}\n\\hline\n\\end{tabular}\n\\end{center}`;
  }
  protected rule() { return "\\noindent\\rule{\\linewidth}{0.4pt}"; }
  protected text(s: string) {
    return s.replace(/[\\{}$&#^_%~]/g, (c) =>
      ({ "\\": "\\textbackslash{}", "^": "\\textasciicircum{}", "~": "\\textasciitilde{}" })[c] ?? `\\${c}`,
    );
  }
  protected strong(s: string) { return `\\textbf{${s}}`; }
  protected emphasis(s: string) { return `\\emph{${s}}`; }
  protected strike(s: string) { return `\\sout{${s}}`; }
  protected inlineCode(s: string) { return `\\texttt{${this.text(s)}}`; }
  protected inlineMath(tex: string) { return `$${tex}$`; }
  protected hardBreak() { return "\\\\\n"; }
  protected link(url: string, text: string) {
    return url.startsWith("#") ? text : `\\href{${url.replace(/[%#]/g, "\\$&")}}{${text}}`;
  }
  protected image(url: string) {
    return `\\includegraphics[width=\\linewidth]{${url}}`;
  }
  protected footnoteRef(id: string) { return `\\footnote{${this.footnoteText(id)}}`; }
}

class RstWriter extends Writer {
  private notes: string[] = [];
  protected wrap(body: string) {
    return this.notes.length ? `${body}\n\n${this.notes.join("\n")}` : body;
  }
  protected heading(n: Heading) {
    const text = this.inlines(n.children);
    const ch = ["=", "-", "~", "^", '"', "'"][n.depth - 1];
    return `${text}\n${ch.repeat(Math.max(3, [...text].length))}`;
  }
  protected quote(n: Blockquote) { return `..\n\n${indent(this.blocks(n.children), "    ")}`; }
  protected alert(kind: string, n: Blockquote) {
    return `.. ${kind}::\n\n${indent(this.blocks(n.children), "   ")}`;
  }
  protected list(n: List, depth: number) { return super.list(n, depth); }
  protected listItem(item: ListItem, ordered: boolean, _n: number, depth: number) {
    const { head, rest } = this.itemParts(item, depth);
    const marker = ordered ? "#. " : "- ";
    const box = item.checked == null ? "" : item.checked ? "☑ " : "☐ ";
    const pad = " ".repeat(marker.length);
    const nested = rest.length ? "\n\n" + indent(rest.join("\n\n"), pad) + "\n" : "";
    return `${marker}${box}${head.replace(/\n/g, "\n" + pad)}${nested}`;
  }
  protected code(n: Code) {
    return `.. code-block::${n.lang ? " " + n.lang : ""}\n\n${indent(n.value, "   ")}`;
  }
  protected mathBlock(tex: string) { return `.. math::\n\n${indent(tex, "   ")}`; }
  protected table(t: Table) {
    const rows = cells(t)
      .map((r) => r.map((c, i) => `${i === 0 ? "   * - " : "     - "}${this.inlines(c) || " "}`).join("\n"))
      .join("\n");
    return `.. list-table::\n   :header-rows: 1\n\n${rows}`;
  }
  protected rule() { return "----"; }
  protected text(s: string) { return s.replace(/([*`|\\])/g, "\\$1"); }
  protected strong(s: string) { return `**${s}**`; }
  protected emphasis(s: string) { return `*${s}*`; }
  protected strike(s: string) { return s; }
  protected inlineCode(s: string) { return `\`\`${s}\`\``; }
  protected inlineMath(tex: string) { return `:math:\`${tex}\``; }
  protected hardBreak() { return "\n"; }
  protected link(url: string, text: string) {
    return url.startsWith("#") ? text : `\`${text || url} <${url}>\`__`;
  }
  protected image(url: string, alt: string) { return `\n\n.. image:: ${url}\n   :alt: ${alt}\n\n`; }
  protected footnoteRef(id: string) {
    const label = id.replace(/\W/g, "");
    if (!this.notes.some((n) => n.startsWith(`.. [#${label}]`))) this.notes.push(`.. [#${label}] ${this.footnoteText(id)}`);
    return ` [#${label}]_`;
  }
}

class AsciidocWriter extends Writer {
  protected heading(n: Heading) { return `${"=".repeat(n.depth + 1)} ${this.inlines(n.children)}`; }
  protected quote(n: Blockquote) { return `____\n${this.blocks(n.children)}\n____`; }
  protected alert(kind: string, n: Blockquote) {
    return `[${kind.toUpperCase()}]\n====\n${this.blocks(n.children)}\n====`;
  }
  protected listItem(item: ListItem, ordered: boolean, _n: number, depth: number) {
    const { head, rest } = this.itemParts(item, depth);
    const marker = (ordered ? "." : "*").repeat(depth + 1);
    const box = item.checked == null ? "" : item.checked ? "[x] " : "[ ] ";
    const extra = rest.map((r) => (r.startsWith("*") || r.startsWith(".") ? r : `+\n${r}`));
    return [`${marker} ${box}${head}`, ...extra].join("\n");
  }
  protected code(n: Code) {
    return `[source${n.lang ? "," + n.lang : ""}]\n----\n${n.value}\n----`;
  }
  protected mathBlock(tex: string) { return `[stem]\n++++\n${tex}\n++++`; }
  protected table(t: Table) {
    const cols = (t.align ?? []).map((a) => (a === "center" ? "^" : a === "right" ? ">" : "<")).join(",");
    const rows = cells(t).map((r) => r.map((c) => `| ${this.inlines(c)}`).join(" "));
    return `[cols="${cols}",options="header"]\n|===\n${rows[0]}\n\n${rows.slice(1).join("\n")}\n|===`;
  }
  protected rule() { return "'''"; }
  protected text(s: string) { return s; }
  protected strong(s: string) { return `*${s}*`; }
  protected emphasis(s: string) { return `_${s}_`; }
  protected strike(s: string) { return `[.line-through]#${s}#`; }
  protected inlineCode(s: string) { return `\`+${s}+\``; }
  protected inlineMath(tex: string) { return `stem:[${tex}]`; }
  protected hardBreak() { return " +\n"; }
  protected link(url: string, text: string) {
    return url.startsWith("#") ? `<<${url.slice(1)},${text}>>` : `${url}[${text}]`;
  }
  protected image(url: string, alt: string) { return `image:${url}[${alt}]`; }
  protected footnoteRef(id: string) { return `footnote:[${this.footnoteText(id)}]`; }
}

class MediaWikiWriter extends Writer {
  private usedRefs = false;
  protected wrap(body: string) {
    return this.usedRefs ? `${body}\n\n== Notes ==\n<references />` : body;
  }
  protected heading(n: Heading) {
    const eq = "=".repeat(n.depth);
    return `${eq} ${this.inlines(n.children)} ${eq}`;
  }
  protected quote(n: Blockquote) { return `<blockquote>\n${this.blocks(n.children)}\n</blockquote>`; }
  protected alert(kind: string, n: Blockquote) {
    return `<blockquote>\n'''${capital(kind)}:''' ${this.blocks(n.children)}\n</blockquote>`;
  }
  protected listItem(item: ListItem, ordered: boolean, _n: number, depth: number) {
    const { head, rest } = this.itemParts(item, depth);
    const box = item.checked == null ? "" : item.checked ? "☑ " : "☐ ";
    return [`${(ordered ? "#" : "*").repeat(depth + 1)} ${box}${head}`, ...rest].join("\n");
  }
  protected code(n: Code) {
    return `<syntaxhighlight${n.lang ? ` lang="${n.lang}"` : ""}>\n${n.value}\n</syntaxhighlight>`;
  }
  protected mathBlock(tex: string) { return `<math display="block">${tex}</math>`; }
  protected table(t: Table) {
    const [head, ...body] = cells(t);
    const h = "! " + head.map((c) => this.inlines(c)).join(" !! ");
    const rows = body.map((r) => "|-\n| " + r.map((c) => this.inlines(c)).join(" || "));
    return `{| class="wikitable"\n|-\n${h}\n${rows.join("\n")}\n|}`;
  }
  protected rule() { return "----"; }
  protected text(s: string) { return s.replace(/([<>])/g, (c) => (c === "<" ? "&lt;" : "&gt;")); }
  protected strong(s: string) { return `'''${s}'''`; }
  protected emphasis(s: string) { return `''${s}''`; }
  protected strike(s: string) { return `<s>${s}</s>`; }
  protected inlineCode(s: string) { return `<code><nowiki>${s}</nowiki></code>`; }
  protected inlineMath(tex: string) { return `<math>${tex}</math>`; }
  protected hardBreak() { return "<br />"; }
  protected link(url: string, text: string) {
    return url.startsWith("#") ? `[[${url}|${text}]]` : `[${url} ${text}]`;
  }
  protected image(url: string, alt: string) { return `[[File:${url.split("/").pop()}|${alt}]]`; }
  protected footnoteRef(id: string) {
    this.usedRefs = true;
    return `<ref>${this.footnoteText(id)}</ref>`;
  }
}

class TextileWriter extends Writer {
  private notes: string[] = [];
  private noteIds = new Map<string, number>();
  protected wrap(body: string) { return this.notes.length ? `${body}\n\n${this.notes.join("\n\n")}` : body; }
  protected heading(n: Heading) { return `h${n.depth}. ${this.inlines(n.children)}`; }
  protected quote(n: Blockquote) {
    const inner = this.blocks(n.children);
    return inner.includes("\n\n") ? `bq.. ${inner}\n\np. ` : `bq. ${inner}`;
  }
  protected alert(kind: string, n: Blockquote) {
    return `bq. *${capital(kind)}:* ${this.blocks(n.children).replace(/\n\n/g, " ")}`;
  }
  protected listItem(item: ListItem, ordered: boolean, _n: number, depth: number) {
    const { head, rest } = this.itemParts(item, depth);
    const box = item.checked == null ? "" : item.checked ? "☑ " : "☐ ";
    return [`${(ordered ? "#" : "*").repeat(depth + 1)} ${box}${head}`, ...rest].join("\n");
  }
  protected code(n: Code) {
    const esc = n.value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return `<pre><code${n.lang ? ` class="language-${n.lang}"` : ""}>\n${esc}\n</code></pre>`;
  }
  protected mathBlock(tex: string) { return `<pre>${tex}</pre>`; }
  protected table(t: Table) {
    const [head, ...body] = cells(t);
    const h = "|" + head.map((c) => `_. ${this.inlines(c)}|`).join("");
    return [h, ...body.map((r) => "|" + r.map((c) => ` ${this.inlines(c)} |`).join(""))].join("\n");
  }
  protected rule() { return "<hr />"; }
  protected text(s: string) { return s; }
  protected strong(s: string) { return `*${s}*`; }
  protected emphasis(s: string) { return `_${s}_`; }
  protected strike(s: string) { return `-${s}-`; }
  protected inlineCode(s: string) { return `@${s}@`; }
  protected inlineMath(tex: string) { return `@${tex}@`; }
  protected hardBreak() { return "\n"; }
  protected link(url: string, text: string) { return `"${text}":${url}`; }
  protected image(url: string, alt: string) { return `!${url}(${alt})!`; }
  protected footnoteRef(id: string) {
    let n = this.noteIds.get(id);
    if (!n) {
      n = this.noteIds.size + 1;
      this.noteIds.set(id, n);
      this.notes.push(`fn${n}. ${this.footnoteText(id)}`);
    }
    return `[${n}]`;
  }
}

class DjotWriter extends Writer {
  private notes: string[] = [];
  protected wrap(body: string) { return this.notes.length ? `${body}\n\n${this.notes.join("\n\n")}` : body; }
  protected heading(n: Heading) { return `${"#".repeat(n.depth)} ${this.inlines(n.children)}`; }
  protected quote(n: Blockquote) { return indent(this.blocks(n.children), "> ").replace(/^$/gm, ">"); }
  protected alert(kind: string, n: Blockquote) { return `::: ${kind}\n${this.blocks(n.children)}\n:::`; }
  protected list(n: List, depth: number) {
    return n.children.map((item, i) => this.listItem(item, n.ordered ?? false, (n.start ?? 1) + i, depth)).join("\n");
  }
  protected listItem(item: ListItem, ordered: boolean, n: number, depth: number) {
    const { head, rest } = this.itemParts(item, depth);
    const marker = ordered ? `${n}. ` : "- ";
    const box = item.checked == null ? "" : item.checked ? "[x] " : "[ ] ";
    const nested = rest.length ? "\n\n" + indent(rest.join("\n\n"), " ".repeat(marker.length)) + "\n" : "";
    return `${marker}${box}${head}${nested}`;
  }
  protected code(n: Code) { return "```" + (n.lang ?? "") + "\n" + n.value + "\n```"; }
  protected mathBlock(tex: string) { return `$$\`${tex}\``; }
  protected table(t: Table) {
    const rows = cells(t).map((r) => "| " + r.map((c) => this.inlines(c)).join(" | ") + " |");
    const sep = "|" + (t.align ?? []).map((a) => (a === "center" ? ":---:" : a === "right" ? "---:" : ":---")).join("|") + "|";
    return [rows[0], sep, ...rows.slice(1)].join("\n");
  }
  protected rule() { return "* * *"; }
  protected text(s: string) { return s.replace(/([*_`[\]{}$\\])/g, "\\$1"); }
  protected strong(s: string) { return `*${s}*`; }
  protected emphasis(s: string) { return `_${s}_`; }
  protected strike(s: string) { return `{-${s}-}`; }
  protected inlineCode(s: string) { return s.includes("`") ? `\`\` ${s} \`\`` : `\`${s}\``; }
  protected inlineMath(tex: string) { return `$\`${tex}\``; }
  protected hardBreak() { return "\\\n"; }
  protected link(url: string, text: string) { return `[${text}](${url})`; }
  protected image(url: string, alt: string) { return `![${alt}](${url})`; }
  protected footnoteRef(id: string) {
    if (!this.notes.some((n) => n.startsWith(`[^${id}]:`))) this.notes.push(`[^${id}]: ${this.footnoteText(id)}`);
    return `[^${id}]`;
  }
}

class RtfWriter extends Writer {
  protected wrap(body: string) {
    return `{\\rtf1\\ansi\\ansicpg1252\\deff0
{\\fonttbl{\\f0\\fswiss Helvetica;}{\\f1\\fmodern Menlo;}}
{\\colortbl;\\red15\\green23\\blue42;\\red29\\green78\\blue216;\\red100\\green116\\blue139;\\red241\\green245\\blue249;}
\\f0\\fs22\\cf1
${body}
}`;
  }
  protected blocks(nodes: RootContent[]) {
    return nodes.map((n) => this.block(n)).filter(Boolean).join("\n");
  }
  private para(content: string, extra = "") { return `{\\pard\\sa160${extra} ${content}\\par}`; }
  protected block(node: RootContent): string {
    return node.type === "paragraph" ? this.para(this.inlines(node.children)) : super.block(node);
  }
  protected heading(n: Heading) {
    const size = [40, 32, 28, 24, 22, 22][n.depth - 1];
    return this.para(`\\b\\fs${size} ${this.inlines(n.children)}\\b0\\fs22`, "\\sb240\\keepn");
  }
  protected quote(n: Blockquote) {
    return n.children
      .map((c) => this.para(`\\cf3 ${c.type === "paragraph" ? this.inlines(c.children) : this.text(plain(c))}\\cf1`, "\\li560"))
      .join("\n");
  }
  protected alert(kind: string, n: Blockquote) { return this.para(`\\b ${capital(kind)}:\\b0`, "\\li560") + "\n" + this.quote(n); }
  protected listItem(item: ListItem, ordered: boolean, num: number, depth: number) {
    const { head, rest } = this.itemParts(item, depth);
    const box = item.checked == null ? "" : item.checked ? "\\u9745? " : "\\u9744? ";
    const marker = ordered ? `${num}.` : "\\bullet";
    const li = 360 + depth * 360;
    return [this.para(`${marker}\\tab ${box}${head}`, `\\li${li}\\fi-360\\sa60`), ...rest].join("\n");
  }
  protected code(n: Code) {
    const lines = n.value.split("\n").map((l) => this.text(l)).join("\\line ");
    return this.para(`\\f1\\fs19 ${lines}\\f0\\fs22`, "\\cbpat4\\li200\\ri200");
  }
  protected mathBlock(tex: string) { return this.para(`\\i ${this.text(tex)}\\i0`, "\\qc"); }
  protected table(t: Table) {
    const rows = cells(t);
    const n = rows[0]?.length ?? 1;
    const width = Math.floor(9000 / n);
    const defs = Array.from({ length: n }, (_, i) => `\\clbrdrt\\brdrs\\clbrdrl\\brdrs\\clbrdrb\\brdrs\\clbrdrr\\brdrs\\cellx${width * (i + 1)}`).join("");
    return rows
      .map((r, i) => `\\trowd\\trgaph108${defs}\n` + r.map((c) => `\\pard\\intbl ${i === 0 ? "\\b " : ""}${this.inlines(c)}${i === 0 ? "\\b0" : ""}\\cell`).join(" ") + "\\row")
      .join("\n") + "\n\\pard";
  }
  protected rule() { return "{\\pard\\brdrb\\brdrs\\brdrw10\\brsp20 \\par}"; }
  protected text(s: string) {
    let out = "";
    for (const ch of s.replace(/\n/g, " ")) {
      const code = ch.codePointAt(0)!;
      if (ch === "\\" || ch === "{" || ch === "}") out += "\\" + ch;
      else if (code > 127) {
        for (const unit of ch.length === 2 ? [ch.charCodeAt(0), ch.charCodeAt(1)] : [code]) {
          out += `\\u${unit > 32767 ? unit - 65536 : unit}?`;
        }
      } else out += ch;
    }
    return out;
  }
  protected strong(s: string) { return `{\\b ${s}}`; }
  protected emphasis(s: string) { return `{\\i ${s}}`; }
  protected strike(s: string) { return `{\\strike ${s}}`; }
  protected inlineCode(s: string) { return `{\\f1\\fs20 ${this.text(s)}}`; }
  protected inlineMath(tex: string) { return `{\\i ${this.text(tex)}}`; }
  protected hardBreak() { return "\\line "; }
  protected link(url: string, text: string) {
    if (url.startsWith("#")) return text;
    return `{\\field{\\*\\fldinst HYPERLINK "${url.replace(/"/g, "")}"}{\\fldrslt{\\cf2\\ul ${text}}}}`;
  }
  protected image(_url: string, alt: string) { return `{\\i [${this.text(alt || "image")}]}`; }
  protected footnoteRef(id: string) {
    return `{\\super\\chftn}{\\footnote\\pard\\plain{\\super\\chftn} ${this.footnoteText(id)}}`;
  }
}

function blockText(n: Nodes): string {
  switch (n.type) {
    case "list":
      return n.children.map((item) => "• " + item.children.map(blockText).join("\n")).join("\n");
    case "table":
      return n.children.map((row) => row.children.map((c) => plain(c)).join(" | ")).join("\n");
    case "blockquote":
      return n.children.map(blockText).join("\n").replace(ALERT_RE, "");
    case "html":
      return n.value.replace(/<[^>]+>/g, "").trim();
    default:
      return plain(n);
  }
}

function toOpml(tree: Root, title: string): string {
  const esc = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;").replace(/\n/g, "&#10;");
  interface Node { text: string; note: string[]; depth: number; kids: Node[] }
  const root: Node = { text: "", note: [], depth: 0, kids: [] };
  const stack = [root];
  for (const n of tree.children) {
    if (n.type === "heading") {
      while (stack.length > 1 && stack[stack.length - 1].depth >= n.depth) stack.pop();
      const node: Node = { text: plain(n), note: [], depth: n.depth, kids: [] };
      stack[stack.length - 1].kids.push(node);
      stack.push(node);
    } else if (n.type !== "yaml" && n.type !== "footnoteDefinition") {
      const text = blockText(n).trim();
      if (text) stack[stack.length - 1].note.push(text);
    }
  }
  const emit = (node: Node, pad: string): string => {
    const note = node.note.length ? ` _note="${esc(node.note.join("\n\n"))}"` : "";
    const open = `${pad}<outline text="${esc(node.text)}"${note}`;
    return node.kids.length ? `${open}>\n${node.kids.map((k) => emit(k, pad + "  ")).join("\n")}\n${pad}</outline>` : `${open}/>`;
  };
  const top = root.note.length ? [{ text: title, note: root.note, depth: 0, kids: [] }, ...root.kids] : root.kids;
  return `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head><title>${esc(title)}</title></head>
  <body>
${top.map((k) => emit(k, "    ")).join("\n")}
  </body>
</opml>
`;
}

const WRITERS: Record<Exclude<TextFormat, "opml">, new () => Writer> = {
  latex: LatexWriter,
  rst: RstWriter,
  asciidoc: AsciidocWriter,
  mediawiki: MediaWikiWriter,
  textile: TextileWriter,
  djot: DjotWriter,
  rtf: RtfWriter,
};

export function convertMarkdown(source: string, format: TextFormat, title = "Document"): string {
  const tree = parseMarkdown(source);
  if (format === "opml") return toOpml(tree, title);
  return new WRITERS[format]().render(tree);
}
