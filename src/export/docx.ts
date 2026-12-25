import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  FootnoteReferenceRun,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type IParagraphOptions,
  type ParagraphChild,
} from "docx";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkFrontmatter from "remark-frontmatter";
import { convertFileSrc } from "@tauri-apps/api/core";
import { localFile } from "../lib/links";
import type {
  BlockContent,
  Blockquote,
  DefinitionContent,
  FootnoteDefinition,
  List,
  ListItem,
  PhrasingContent,
  Root,
  RootContent,
  Table as MdTable,
} from "mdast";

const COLORS = {
  fg: "0F172A",
  muted: "64748B",
  link: "1D4ED8",
  codeBg: "F1F5F9",
  border: "CBD5E1",
  headerBg: "F8FAFC",
};
const MONO = "Consolas";
const MAX_IMAGE_WIDTH = 600;
const ALERTS: Record<string, string> = {
  NOTE: "3B82F6",
  TIP: "10B981",
  IMPORTANT: "8B5CF6",
  WARNING: "F59E0B",
  CAUTION: "EF4444",
};

const HEADINGS = [
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
  HeadingLevel.HEADING_5,
  HeadingLevel.HEADING_6,
];

interface Marks {
  bold?: boolean;
  italics?: boolean;
  strike?: boolean;
  code?: boolean;
  link?: boolean;
}

type Block = Paragraph | Table;

interface ImageData {
  data: ArrayBuffer;
  type: "png" | "jpg" | "gif" | "bmp";
  width: number;
  height: number;
}

class DocxWriter {
  private footnotes: Record<number, { children: Paragraph[] }> = {};
  private footnoteIds = new Map<string, number>();
  private footnoteDefs = new Map<string, FootnoteDefinition>();
  private listInstance = 0;
  private images = new Map<string, ImageData | null>();

  constructor(
    private baseDir: string | null,
    private bodyFont: string,
  ) {}

  async build(tree: Root): Promise<Document> {
    for (const node of tree.children) {
      if (node.type === "footnoteDefinition") this.footnoteDefs.set(node.identifier, node);
    }
    await this.preloadImages(tree);
    const children = this.blocks(tree.children);
    return new Document({
      creator: "mado",
      styles: {
        default: {
          document: { run: { font: this.bodyFont, size: 22, color: COLORS.fg }, paragraph: { spacing: { after: 120, line: 300 } } },
          heading1: { run: { size: 40, bold: true, color: COLORS.fg }, paragraph: { spacing: { before: 360, after: 120 } } },
          heading2: { run: { size: 32, bold: true, color: COLORS.fg }, paragraph: { spacing: { before: 300, after: 100 } } },
          heading3: { run: { size: 26, bold: true, color: COLORS.fg }, paragraph: { spacing: { before: 240, after: 80 } } },
          heading4: { run: { size: 23, bold: true, color: COLORS.fg }, paragraph: { spacing: { before: 200, after: 60 } } },
          heading5: { run: { size: 22, bold: true, color: COLORS.fg } },
          heading6: { run: { size: 22, bold: true, color: COLORS.muted } },
          hyperlink: { run: { color: COLORS.link, underline: {} } },
        },
      },
      numbering: {
        config: [
          {
            reference: "ordered",
            levels: Array.from({ length: 6 }, (_, level) => ({
              level,
              format: [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN][level % 3],
              text: `%${level + 1}.`,
              alignment: AlignmentType.START,
              style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
            })),
          },
        ],
      },
      footnotes: this.footnotes,
      sections: [{ children: children.length ? children : [new Paragraph("")] }],
    });
  }

  private blocks(nodes: (RootContent | BlockContent | DefinitionContent)[], ctx: IParagraphOptions = {}): Block[] {
    return nodes.flatMap((n) => this.block(n, ctx));
  }

  private block(node: RootContent | BlockContent | DefinitionContent, ctx: IParagraphOptions): Block[] {
    switch (node.type) {
      case "heading":
        return [new Paragraph({ ...ctx, heading: HEADINGS[node.depth - 1], children: this.inlines(node.children) })];
      case "paragraph":
        return [new Paragraph({ ...ctx, children: this.inlines(node.children) })];
      case "thematicBreak":
        return [
          new Paragraph({
            border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: COLORS.border, space: 1 } },
            spacing: { before: 120, after: 240 },
          }),
        ];
      case "code":
        return this.codeBlock(node.value, node.lang ?? "", ctx);
      case "math":
        return [
          new Paragraph({
            ...ctx,
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ text: node.value, font: "Cambria Math", italics: true })],
          }),
        ];
      case "blockquote":
        return this.blockquote(node, ctx);
      case "list":
        return this.list(node, 0);
      case "table":
        return [this.table(node)];
      case "html": {
        const text = node.value.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, "").trim();
        return text ? [new Paragraph({ ...ctx, children: [new TextRun(text)] })] : [];
      }
      case "yaml":
        return this.codeBlock(node.value, "yaml", ctx, COLORS.muted);
      case "footnoteDefinition":
      case "definition":
        return [];
      default:
        return [];
    }
  }

  private codeBlock(value: string, lang: string, ctx: IParagraphOptions, color?: string): Block[] {
    if (lang === "mermaid") {
      value = `[Mermaid diagram]\n${value}`;
    }
    const lines = value.split("\n");
    return [
      new Paragraph({
        ...ctx,
        shading: { type: ShadingType.CLEAR, fill: COLORS.codeBg, color: "auto" },
        border: {
          top: { style: BorderStyle.SINGLE, size: 4, color: COLORS.border, space: 4 },
          bottom: { style: BorderStyle.SINGLE, size: 4, color: COLORS.border, space: 4 },
          left: { style: BorderStyle.SINGLE, size: 4, color: COLORS.border, space: 4 },
          right: { style: BorderStyle.SINGLE, size: 4, color: COLORS.border, space: 4 },
        },
        spacing: { before: 120, after: 160, line: 260 },
        children: lines.map(
          (line, i) => new TextRun({ text: line, font: MONO, size: 19, color, break: i > 0 ? 1 : 0 }),
        ),
      }),
    ];
  }

  private blockquote(node: Blockquote, ctx: IParagraphOptions): Block[] {
    let accent = COLORS.border;
    let title: string | null = null;
    const first = node.children[0];
    if (first?.type === "paragraph" && first.children[0]?.type === "text") {
      const m = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i.exec(first.children[0].value);
      if (m) {
        const kind = m[1].toUpperCase();
        accent = ALERTS[kind];
        title = kind[0] + kind.slice(1).toLowerCase();
        first.children[0] = { ...first.children[0], value: first.children[0].value.slice(m[0].length) };
      }
    }
    const quoteCtx: IParagraphOptions = {
      ...ctx,
      indent: { left: 360 },
      border: { left: { style: BorderStyle.SINGLE, size: 18, color: accent, space: 10 } },
    };
    const out: Block[] = [];
    if (title) {
      out.push(new Paragraph({ ...quoteCtx, children: [new TextRun({ text: title, bold: true, color: accent })] }));
    }
    return out.concat(this.blocks(node.children, quoteCtx));
  }

  private list(node: List, level: number): Block[] {
    const instance = ++this.listInstance;
    return node.children.flatMap((item) => this.listItem(item, node.ordered ?? false, level, instance));
  }

  private listItem(item: ListItem, ordered: boolean, level: number, instance: number): Block[] {
    const marker: IParagraphOptions = ordered
      ? { numbering: { reference: "ordered", level, instance } }
      : { bullet: { level } };
    const out: Block[] = [];
    let first = true;
    for (const child of item.children) {
      if (child.type === "list") {
        out.push(...this.list(child, level + 1));
        continue;
      }
      if (child.type === "paragraph") {
        const runs = this.inlines(child.children);
        if (first && item.checked != null) runs.unshift(new TextRun({ text: item.checked ? "☑ " : "☐ " }));
        out.push(
          new Paragraph(
            first
              ? { ...marker, children: runs, spacing: { after: 60 } }
              : { indent: { left: 720 * (level + 1) }, children: runs, spacing: { after: 60 } },
          ),
        );
        first = false;
        continue;
      }
      out.push(...this.block(child, { indent: { left: 720 * (level + 1) } }));
      first = false;
    }
    return out;
  }

  private table(node: MdTable): Table {
    const align = node.align ?? [];
    const toAlign = (a: string | null | undefined) =>
      a === "center" ? AlignmentType.CENTER : a === "right" ? AlignmentType.RIGHT : AlignmentType.LEFT;
    const border = { style: BorderStyle.SINGLE, size: 4, color: COLORS.border };
    return new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border },
      rows: node.children.map(
        (row, r) =>
          new TableRow({
            tableHeader: r === 0,
            children: row.children.map(
              (cell, c) =>
                new TableCell({
                  shading: r === 0 ? { type: ShadingType.CLEAR, fill: COLORS.headerBg, color: "auto" } : undefined,
                  margins: { top: 60, bottom: 60, left: 100, right: 100 },
                  children: [
                    new Paragraph({
                      alignment: toAlign(align[c]),
                      spacing: { after: 0 },
                      children: this.inlines(cell.children, r === 0 ? { bold: true } : {}),
                    }),
                  ],
                }),
            ),
          }),
      ),
    });
  }

  private inlines(nodes: PhrasingContent[], marks: Marks = {}): ParagraphChild[] {
    return nodes.flatMap((n) => this.inline(n, marks));
  }

  private run(text: string, marks: Marks): TextRun {
    return new TextRun({
      text,
      bold: marks.bold,
      italics: marks.italics,
      strike: marks.strike,
      style: marks.link ? "Hyperlink" : undefined,
      ...(marks.code
        ? { font: MONO, size: 20, shading: { type: ShadingType.CLEAR, fill: COLORS.codeBg, color: "auto" } }
        : {}),
    });
  }

  private inline(node: PhrasingContent, marks: Marks): ParagraphChild[] {
    switch (node.type) {
      case "text":
        return [this.run(node.value.replace(/\n/g, " "), marks)];
      case "strong":
        return this.inlines(node.children, { ...marks, bold: true });
      case "emphasis":
        return this.inlines(node.children, { ...marks, italics: true });
      case "delete":
        return this.inlines(node.children, { ...marks, strike: true });
      case "inlineCode":
        return [this.run(node.value, { ...marks, code: true })];
      case "inlineMath":
        return [new TextRun({ text: node.value, font: "Cambria Math", italics: true })];
      case "break":
        return [new TextRun({ text: "", break: 1 })];
      case "link":
        if (node.url.startsWith("#")) return this.inlines(node.children, marks);
        return [new ExternalHyperlink({ link: node.url, children: this.inlines(node.children, { ...marks, link: true }) as TextRun[] })];
      case "image": {
        const img = this.images.get(node.url);
        if (!img) return [this.run(`[${node.alt || "image"}]`, { ...marks, italics: true })];
        const scale = Math.min(1, MAX_IMAGE_WIDTH / img.width);
        return [
          new ImageRun({
            type: img.type,
            data: img.data,
            transformation: { width: Math.round(img.width * scale), height: Math.round(img.height * scale) },
            altText: { name: node.alt ?? "image", description: node.alt ?? "", title: node.title ?? "" },
          }),
        ];
      }
      case "footnoteReference":
        return [new FootnoteReferenceRun(this.footnote(node.identifier))];
      case "html":
        return /^<br\s*\/?>$/i.test(node.value) ? [new TextRun({ text: "", break: 1 })] : [];
      default:
        return "children" in node ? this.inlines(node.children as PhrasingContent[], marks) : [];
    }
  }

  private footnote(identifier: string): number {
    const existing = this.footnoteIds.get(identifier);
    if (existing) return existing;
    const id = this.footnoteIds.size + 1;
    this.footnoteIds.set(identifier, id);
    const def = this.footnoteDefs.get(identifier);
    const paragraphs = (def ? this.blocks(def.children) : []).filter((b): b is Paragraph => b instanceof Paragraph);
    this.footnotes[id] = { children: paragraphs.length ? paragraphs : [new Paragraph("")] };
    return id;
  }

  private async preloadImages(tree: Root) {
    const urls = new Set<string>();
    const walk = (n: { type: string; url?: string; children?: unknown[] }) => {
      if (n.type === "image" && n.url) urls.add(n.url);
      (n.children as (typeof n)[] | undefined)?.forEach(walk);
    };
    walk(tree);
    await Promise.all([...urls].map(async (url) => this.images.set(url, await this.loadImage(url))));
  }

  private async loadImage(url: string): Promise<ImageData | null> {
    try {
      const src = /^(https?:|data:)/i.test(url)
        ? url
        : convertFileSrc(localFile(this.baseDir ?? "/", url));
      const res = await fetch(src);
      if (!res.ok) return null;
      const blob = await res.blob();
      const type = imageType(blob.type, url);
      if (!type) return null;
      const bitmap = await createImageBitmap(blob);
      const data = await blob.arrayBuffer();
      const out = { data, type, width: bitmap.width, height: bitmap.height };
      bitmap.close();
      return out;
    } catch {
      return null;
    }
  }
}

function imageType(mime: string, url: string): ImageData["type"] | null {
  const ext = (mime.split("/")[1] ?? url.split(".").pop() ?? "").toLowerCase();
  if (ext === "png") return "png";
  if (ext === "jpeg" || ext === "jpg") return "jpg";
  if (ext === "gif") return "gif";
  if (ext === "bmp") return "bmp";
  return null;
}

const FONT_FOR: Record<string, string> = {
  lora: "Georgia",
  ioskeley: "Consolas",
  iosevka: "Consolas",
  maple: "Consolas",
};

export async function markdownToDocx(source: string, baseDir: string | null, fontId?: string): Promise<Uint8Array> {
  const tree = unified().use(remarkParse).use(remarkFrontmatter, ["yaml"]).use(remarkGfm).use(remarkMath).parse(source) as Root;
  const doc = await new DocxWriter(baseDir, FONT_FOR[fontId ?? ""] ?? "Calibri").build(tree);
  return new Uint8Array(await (await Packer.toBlob(doc)).arrayBuffer());
}
