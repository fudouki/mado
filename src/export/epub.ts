import { strToU8, zipSync, type Zippable } from "fflate";
import tokensCss from "../styles/tokens.css?raw";
import proseCss from "../styles/prose.css?raw";
import type { Heading } from "../render/markdown";

export interface EpubInput {
  title: string;
  html: string;
  headings: Heading[];
  language?: string;
}

const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  svg: "image/svg+xml",
  webp: "image/webp",
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const XHTML_NS = "http://www.w3.org/1999/xhtml";
const SVG_NS = "http://www.w3.org/2000/svg";
const MATHML_NS = "http://www.w3.org/1998/Math/MathML";
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const escText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s: string) => escText(s).replace(/"/g, "&quot;");

function serialize(node: Node, parentNs: string, parentName = ""): string {
  if (node.nodeType === 3) return escText(node.nodeValue ?? "");
  if (node.nodeType !== 1) return "";
  const el = node as Element;
  const name = el.localName;
  let ns = el.namespaceURI ?? XHTML_NS;
  if (ns === XHTML_NS) {
    if (name === "svg") ns = SVG_NS;
    else if (name === "math") ns = MATHML_NS;
    else if (parentNs !== XHTML_NS && parentName !== "foreignObject") ns = parentNs;
  }
  let attrs = ns !== parentNs ? ` xmlns="${ns}"` : "";
  let needsXlink = false;
  for (const a of Array.from(el.attributes)) {
    if (a.name === "xmlns") continue;
    if (a.name.startsWith("xlink:")) needsXlink = true;
    if (a.name.startsWith("xmlns:")) continue;
    attrs += ` ${a.name}="${escAttr(a.value)}"`;
  }
  if (needsXlink) attrs += ' xmlns:xlink="http://www.w3.org/1999/xlink"';
  const kids = Array.from(el.childNodes).map((c) => serialize(c, ns, name)).join("");
  if (!kids && (VOID.has(name) || ns !== XHTML_NS)) return `<${name}${attrs}/>`;
  return `<${name}${attrs}>${kids}</${name}>`;
}

function toXhtml(fragment: Element): string {
  return Array.from(fragment.childNodes).map((c) => serialize(c, XHTML_NS)).join("");
}

async function embedImages(root: Element, files: Zippable, manifest: string[]) {
  let n = 0;
  for (const img of Array.from(root.querySelectorAll("img"))) {
    const src = img.getAttribute("src") ?? "";
    try {
      const res = await fetch(src);
      if (!res.ok) throw new Error(String(res.status));
      const blob = await res.blob();
      const ext = (blob.type.split("/")[1] ?? src.split(".").pop() ?? "png").replace("jpeg", "jpg").replace("svg+xml", "svg");
      const mime = MIME_BY_EXT[ext];
      if (!mime) throw new Error("unsupported image type");
      const name = `images/img${++n}.${ext}`;
      files[`OEBPS/${name}`] = new Uint8Array(await blob.arrayBuffer());
      manifest.push(`<item id="img${n}" href="${name}" media-type="${mime}"/>`);
      img.setAttribute("src", name);
    } catch {
      const span = img.ownerDocument.createElement("span");
      span.textContent = img.alt ? `[${img.alt}]` : "[image]";
      img.replaceWith(span);
    }
  }
}

function navXhtml(title: string, headings: Heading[]): string {
  const top = Math.min(...headings.map((h) => h.depth), 6);
  let out = "<ol>";
  let depth = top;
  let open = false;
  for (const h of headings) {
    while (depth < h.depth) {
      out += "<ol>";
      depth++;
      open = false;
    }
    while (depth > h.depth) {
      out += "</li></ol>";
      depth--;
    }
    if (open) out += "</li>";
    out += `<li><a href="chapter.xhtml#${esc(h.id)}">${esc(h.text)}</a>`;
    open = true;
  }
  while (depth > top) {
    out += "</li></ol>";
    depth--;
  }
  out += open ? "</li></ol>" : `<li><a href="chapter.xhtml">${esc(title)}</a></li></ol>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><meta charset="utf-8"/><title>${esc(title)}</title></head>
<body><nav epub:type="toc" id="toc"><h1>Contents</h1>${out}</nav></body>
</html>
`;
}

export async function buildEpub({ title, html, headings, language = "en" }: EpubInput): Promise<Uint8Array> {
  const parsed = new DOMParser().parseFromString(`<!doctype html><html><body><article class="prose">${html}</article></body></html>`, "text/html");
  const article = parsed.querySelector("article")!;
  article.querySelectorAll(".code-copy, .code-wrap").forEach((b) => b.remove());

  const files: Zippable = {};
  const manifest: string[] = [];
  await embedImages(article, files, manifest);

  const body = toXhtml(article);
  const props = [body.includes("<math") && "mathml", body.includes("<svg") && "svg"].filter(Boolean).join(" ");
  const id = `urn:uuid:${crypto.randomUUID()}`;
  const modified = new Date().toISOString().replace(/\.\d+Z$/, "Z");

  const chapter = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${language}" lang="${language}" data-theme="light" data-theme-base="light">
<head><meta charset="utf-8"/><title>${esc(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body><article class="prose">${body}</article></body>
</html>
`;

  const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="${language}">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">${id}</dc:identifier>
    <dc:title>${esc(title)}</dc:title>
    <dc:language>${language}</dc:language>
    <dc:creator>mado</dc:creator>
    <meta property="dcterms:modified">${modified}</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="chapter" href="chapter.xhtml" media-type="application/xhtml+xml"${props ? ` properties="${props}"` : ""}/>
    <item id="css" href="style.css" media-type="text/css"/>
    ${manifest.join("\n    ")}
  </manifest>
  <spine>
    <itemref idref="chapter"/>
  </spine>
</package>
`;

  const css = `${tokensCss}\n${proseCss}\nbody { margin: 0 4%; background: var(--md-bg); color: var(--md-fg); }\n.prose .mermaid-block svg { max-width: 100%; height: auto; }\n`;

  const zip: Zippable = {
    mimetype: [strToU8("application/epub+zip"), { level: 0 }],
    "META-INF/container.xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>
`),
    "OEBPS/content.opf": strToU8(opf),
    "OEBPS/nav.xhtml": strToU8(navXhtml(title, headings)),
    "OEBPS/chapter.xhtml": strToU8(chapter),
    "OEBPS/style.css": strToU8(css),
    ...files,
  };
  return zipSync(zip, { level: 6 });
}
