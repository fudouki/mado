export function unwrapMarkdown(text: string): string {
  const m = /^\s*(`{3,}|~{3,})[ \t]*(?:markdown|md)[ \t]*\r?\n([\s\S]*?)\r?\n?\1[ \t]*\s*$/i.exec(text);
  return m && !new RegExp(`^${m[1]}`, "m").test(m[2]) ? m[2] : text;
}

export function titleOf(text: string): string | null {
  const body = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "");
  const line = /^#{1,6}[ \t]+(.+)$/m.exec(body)?.[1] ?? body.split("\n").find((l) => /[\p{L}\p{N}]/u.test(l)) ?? "";
  const name = line
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`~#>[\]]/g, "")
    .replace(/[/\\:?"<>|\p{Cc}]+/gu, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s.-]+/, "")
    .trim();
  if (name.length <= 60) return name || null;
  return name.slice(0, 60).replace(/\s+\S*$/, "");
}
