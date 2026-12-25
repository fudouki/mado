const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

export function resolvePath(baseDir: string, path: string): string {
  const out: string[] = [];
  for (const part of (path.startsWith("/") ? path : `${baseDir}/${path}`).split("/")) {
    if (part === "..") out.pop();
    else if (part && part !== ".") out.push(part);
  }
  return `/${out.join("/")}`;
}

export const localFile = (baseDir: string, url: string) => resolvePath(baseDir, decode(url));

export function linkTo(baseDir: string | null, file: string): string {
  const to = file.split("/");
  const from = baseDir?.split("/") ?? [];
  let same = 0;
  while (same < from.length && same < to.length - 1 && from[same] === to[same]) same++;
  const path = same > 3 || same === from.length ? [...from.slice(same).fill(".."), ...to.slice(same)].join("/") : file;
  return path.replace(/[%\s()<>#?\\]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);
}

export function splitHref(href: string): { path: string; hash: string } {
  const at = href.indexOf("#");
  return at < 0
    ? { path: decode(href), hash: "" }
    : { path: decode(href.slice(0, at)), hash: decode(href.slice(at + 1)) };
}

const NOTE_EXT = /\.(md|markdown|txt)$/i;

export function parseWikiLink(inner: string): { href: string; text: string } | null {
  const bar = inner.indexOf("|");
  const target = (bar < 0 ? inner : inner.slice(0, bar)).trim();
  const alias = bar < 0 ? "" : inner.slice(bar + 1).trim();
  const at = target.indexOf("#");
  const note = (at < 0 ? target : target.slice(0, at)).trim();
  const part = at < 0 ? "" : target.slice(at + 1).trim();
  if (!note && !part) return null;
  const file = note && !NOTE_EXT.test(note) ? `${note}.md` : note;
  return {
    href: file.split("/").map(encodeURIComponent).join("/") + (part ? `#${encodeURIComponent(part)}` : ""),
    text: alias || [note, part].filter(Boolean).join(" › "),
  };
}
