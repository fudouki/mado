import { unified, type Plugin } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkFrontmatter from "remark-frontmatter";
import remarkRehype from "remark-rehype";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema, type Options as Schema } from "rehype-sanitize";
import rehypeSlug from "rehype-slug";
import rehypeStringify from "rehype-stringify";
import { visit } from "unist-util-visit";
import { toString } from "hast-util-to-string";
import { convertFileSrc } from "@tauri-apps/api/core";
import type { Root as MdRoot, Paragraph, PhrasingContent, Text } from "mdast";
import type { Element, Root as HastRoot } from "hast";
import { parseWikiLink, localFile } from "../lib/links.ts";

export interface Heading {
  depth: number;
  text: string;
  id: string;
}

export interface Rendered {
  html: string;
  headings: Heading[];
  tasks: boolean[];
}

type Extra = "math" | "code";
const extras: Partial<Record<Extra, Plugin<[object?], HastRoot>>> = {};
const loading: Partial<Record<Extra, Promise<void>>> = {};

export function registerExtra(name: Extra, plugin: unknown) {
  extras[name] = plugin as Plugin<[object?], HastRoot>;
}

const LOADERS: Record<Extra, () => Promise<{ default: unknown }>> = {
  math: () => import("./math"),
  code: () => import("rehype-highlight"),
};

export function prepareRenderer(source: string): Promise<unknown> | null {
  const wanted: Extra[] = [];
  if (!extras.math && /\$|(?:```|~~~)\s*math/.test(source)) wanted.push("math");
  if (!extras.code && /(?:```|~~~)[ \t]*[\w{]/.test(source)) wanted.push("code");
  if (wanted.length === 0) return null;
  return Promise.all(
    wanted.map((name) => (loading[name] ??= LOADERS[name]().then((m) => registerExtra(name, m.default)))),
  );
}

const ALERT_RE = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i;

function remarkAlerts() {
  return (tree: MdRoot) => {
    visit(tree, "blockquote", (node) => {
      const first = node.children[0] as Paragraph | undefined;
      const text = first?.type === "paragraph" ? (first.children[0] as Text | undefined) : undefined;
      const match = text?.type === "text" ? ALERT_RE.exec(text.value) : null;
      if (!first || !text || !match) return;
      const kind = match[1].toLowerCase();
      text.value = text.value.slice(match[0].length).replace(/^\n/, "");
      if (!text.value) first.children.shift();
      if (first.children.length === 0) node.children.shift();
      node.data = { hProperties: { className: ["gfm-alert", `gfm-alert-${kind}`] } };
      node.children.unshift({
        type: "paragraph",
        data: { hProperties: { className: ["gfm-alert-title"] } },
        children: [{ type: "text", value: kind[0].toUpperCase() + kind.slice(1) }],
      });
    });
  };
}

const WIKI_LINK = /(?<!!)\[\[([^[\]\n]+)\]\]/g;

function remarkWikiLinks() {
  return (tree: MdRoot) => {
    visit(tree, "text", (node, index, parent) => {
      if (!parent || index === undefined || parent.type === "link" || !node.value.includes("[[")) return;
      const out: PhrasingContent[] = [];
      let from = 0;
      for (const m of node.value.matchAll(WIKI_LINK)) {
        const link = parseWikiLink(m[1]);
        if (!link) continue;
        if (m.index > from) out.push({ type: "text", value: node.value.slice(from, m.index) });
        out.push({
          type: "link",
          url: link.href,
          data: { hProperties: { className: ["wikilink"] } },
          children: [{ type: "text", value: link.text }],
        });
        from = m.index + m[0].length;
      }
      if (!out.length) return;
      if (from < node.value.length) out.push({ type: "text", value: node.value.slice(from) });
      parent.children.splice(index, 1, ...out);
      return index + out.length;
    });
  };
}

const TASK_MARK = /^\[[ \txX\r\n]\]/;

function remarkTaskOffsets(options: { source: string; offsets: Set<number> }) {
  return (tree: MdRoot) => {
    visit(tree, "listItem", (item) => {
      if (item.checked == null) return;
      const from = item.position?.start.offset;
      const to = item.children[0]?.position?.start.offset;
      if (from === undefined || to === undefined) return;
      const at = from + options.source.slice(from, to).lastIndexOf("[");
      if (at < from || !TASK_MARK.test(options.source.slice(at, at + 3))) return;
      options.offsets.add(at);
      item.data = { ...item.data, hProperties: { ...item.data?.hProperties, dataTask: at } };
    });
  };
}

function rehypeInteractiveTasks(options: { offsets: Set<number>; out: boolean[] }) {
  return (tree: HastRoot) => {
    visit(tree, "element", (li) => {
      if (li.tagName !== "li" || li.properties.dataTask === undefined) return;
      const at = Number(li.properties.dataTask);
      delete li.properties.dataTask;
      if (!options.offsets.delete(at)) return;
      const lead = li.children.find((c): c is Element => c.type === "element");
      const box = lead?.tagName === "p" ? lead.children.find((c): c is Element => c.type === "element") : lead;
      if (box?.tagName !== "input") return;
      options.out.push(box.properties.checked === true);
      const label = toString(lead?.tagName === "p" ? lead : li).trim().split("\n")[0];
      box.properties = { type: "checkbox", dataTask: at, ariaLabel: label };
    });
  };
}

const classOf = (el: Element) => {
  const c = el.properties?.className;
  return Array.isArray(c) ? c.map(String) : [];
};

function rehypeWideNumbers() {
  return (tree: HastRoot) => {
    visit(tree, "element", (node) => {
      if (node.tagName !== "ol") return;
      const items = node.children.filter((c) => c.type === "element").length;
      if (Number(node.properties.start ?? 1) + items - 1 > 99) node.properties.className = ["ol-wide"];
    });
  };
}

function rehypeMermaid() {
  return (tree: HastRoot) => {
    visit(tree, "element", (node, index, parent) => {
      if (node.tagName !== "pre" || !parent || index === undefined) return;
      const code = node.children[0] as Element | undefined;
      if (code?.type !== "element" || !classOf(code).includes("language-mermaid")) return;
      parent.children[index] = {
        type: "element",
        tagName: "div",
        properties: { className: ["mermaid-block"] },
        children: [{ type: "text", value: toString(code) }],
      };
    });
  };
}

function rehypeCodeChrome() {
  return (tree: HastRoot) => {
    visit(tree, "element", (node, index, parent) => {
      if (node.tagName !== "pre" || !parent || index === undefined) return;
      if (parent.type === "element" && classOf(parent).includes("code-block")) return;
      const code = node.children[0] as Element | undefined;
      if (code?.type !== "element" || code.tagName !== "code") return;
      const lang = classOf(code).find((c) => c.startsWith("language-"))?.slice(9) ?? "";
      if (lang === "math") return;
      parent.children[index] = {
        type: "element",
        tagName: "div",
        properties: { className: ["code-block"] },
        children: [
          {
            type: "element",
            tagName: "div",
            properties: { className: ["code-head"] },
            children: [
              { type: "element", tagName: "span", properties: { className: ["code-lang"] }, children: [{ type: "text", value: lang }] },
              { type: "element", tagName: "button", properties: { className: ["code-wrap"], type: "button", title: "Wrap long lines" }, children: [{ type: "text", value: "Wrap" }] },
              { type: "element", tagName: "button", properties: { className: ["code-copy"], type: "button", title: "Copy code" }, children: [{ type: "text", value: "Copy" }] },
            ],
          },
          node,
        ],
      };
    });
  };
}

function rehypeLocalImages(options: { baseDir: string | null }) {
  return (tree: HastRoot) => {
    if (!options.baseDir) return;
    visit(tree, "element", (node) => {
      if (node.tagName !== "img") return;
      const src = String(node.properties?.src ?? "");
      if (!src || /^(https?:|data:|asset:|blob:)/i.test(src)) return;
      node.properties.src = convertFileSrc(localFile(options.baseDir!, src));
    });
  };
}

function rehypeCollectHeadings(options: { out: Heading[] }) {
  return (tree: HastRoot) => {
    visit(tree, "element", (node) => {
      const m = /^h([1-6])$/.exec(node.tagName);
      if (!m || node.properties?.id === "footnote-label" || node.properties?.id === "user-content-footnote-label") return;
      options.out.push({ depth: Number(m[1]), text: toString(node), id: String(node.properties?.id ?? "") });
    });
  };
}

const schema: Schema = {
  ...defaultSchema,
  clobberPrefix: "",
  clobber: [],
  attributes: {
    ...defaultSchema.attributes,
    a: [
      ...(defaultSchema.attributes?.a ?? []).filter((rule) => !(Array.isArray(rule) && rule[0] === "className")),
      ["className", "data-footnote-backref", "wikilink"],
    ],
    "*": [...(defaultSchema.attributes?.["*"] ?? []), "className"],
    li: [...(defaultSchema.attributes?.li ?? []), "dataTask"],
  },
};

export interface RenderOptions {
  mathml?: boolean;
  interactive?: boolean;
}

export function renderMarkdown(source: string, baseDir: string | null, options: RenderOptions = {}): Rendered {
  const headings: Heading[] = [];
  const tasks: boolean[] = [];
  const offsets = new Set<number>();
  const file = unified()
    .use(remarkParse)
    .use(remarkFrontmatter, ["yaml"])
    .use(remarkGfm)
    .use(remarkMath)
    .use(remarkAlerts)
    .use(remarkWikiLinks)
    .use(options.interactive ? [[remarkTaskOffsets, { source, offsets }]] : [])
    .use(remarkRehype, {
      allowDangerousHtml: true,
      handlers: {
        yaml: (_state, node: { value: string }) => ({
          type: "element",
          tagName: "pre",
          properties: { className: ["frontmatter-box"] },
          children: [{ type: "text", value: node.value }],
        }),
      },
    })
    .use(rehypeRaw)
    .use(rehypeSanitize, schema)
    .use(options.interactive ? [[rehypeInteractiveTasks, { offsets, out: tasks }]] : [])
    .use(rehypeWideNumbers)
    .use(rehypeMermaid)
    .use(extras.math ? [[extras.math, options.mathml ? { output: "mathml" } : {}]] : [])
    .use(extras.code ? [[extras.code, { detect: false, plainText: ["txt", "text", "plain"] }]] : [])
    .use(rehypeCodeChrome)
    .use(rehypeLocalImages, { baseDir })
    .use(rehypeSlug)
    .use(rehypeCollectHeadings, { out: headings })
    .use(rehypeStringify)
    .processSync(source);
  return { html: String(file), headings, tasks };
}

let last: { source: string; baseDir: string | null; extras: number; out: Rendered } | null = null;

export function renderPreview(source: string, baseDir: string | null): Rendered {
  const loaded = Object.keys(extras).length;
  if (last?.source === source && last.baseDir === baseDir && last.extras === loaded) return last.out;
  const out = renderMarkdown(source, baseDir, { interactive: true });
  last = { source, baseDir, extras: loaded, out };
  return out;
}

const withoutMarks = (s: string) => s.replace(/\[[ \txX]\]/g, "[ ]");

export function setTask(source: string, rendered: string, offset: number, index: number, done: boolean): string | null {
  if (source !== rendered && withoutMarks(source) !== withoutMarks(rendered)) return null;
  if (!TASK_MARK.test(source.slice(offset, offset + 3))) return null;
  const next = source.slice(0, offset + 1) + (done ? "x" : " ") + source.slice(offset + 2);
  if (last?.source === source) {
    last = { ...last, source: next, out: { ...last.out, tasks: last.out.tasks.map((t, i) => (i === index ? done : t)) } };
  }
  return next;
}
