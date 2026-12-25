const FRONTMATTER = /^\uFEFF?---[ \t]*\r?\n(?:[\s\S]*?\r?\n)?---[ \t]*(?:\r?\n|$)(?:[ \t]*\r?\n)*/;

export function splitFrontmatter(source: string): { head: string; body: string } {
  const head = FRONTMATTER.exec(source)?.[0] ?? "";
  return { head, body: source.slice(head.length) };
}

export function keepSyntax(escaped: string): string {
  return escaped
    .replace(/(?<!\\)\\?\[\\?\[([^[\]\n]+)\\?\]\\?\]/g, (_, inner: string) => `[[${inner.replace(/\\([_*|~#])/g, "$1")}]]`)
    .replace(/^\\\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\\?\]/i, "[!$1]");
}

export function bulletOf(source: string): "-" | "*" | "+" {
  return (/^[ \t]*([-*+])[ \t]+\S/m.exec(source)?.[1] as "-" | "*" | "+" | undefined) ?? "-";
}
