import { useEffect, useMemo, useRef, useState } from "react";
import { FileText, Link } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { useDocs } from "../app/store/docs";
import { dirname } from "../lib/files";
import { linkTo } from "../lib/links";
import { useT } from "../i18n";

const MAX_SHOWN = 200;

const basename = (p: string) => p.split("/").pop()!;
const bare = (name: string) => name.replace(/\.(md|markdown|txt)$/i, "");
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function asUrl(text: string): string | null {
  if (/^(https?:\/\/|mailto:)\S+$/i.test(text)) return text;
  return /^[\w-]+(\.[\w-]+)*\.[a-z]{2,}([/?#]\S*)?$/i.test(text) && !/\.(md|markdown|txt)$/i.test(text) ? `https://${text}` : null;
}

interface Folder {
  root: string;
  notes: string[];
}

interface Props {
  docPath: string | null;
  onPick: (href: string, name: string) => void;
}

export function LinkPicker({ docPath, onPick }: Props) {
  const t = useT();
  const docs = useDocs((s) => s.docs);
  const [folder, setFolder] = useState<Folder | null>(null);
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const baseDir = docPath && dirname(docPath);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const field = input.current!;
    field.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && before?.focus();
    field.addEventListener("keydown", onKey);
    return () => field.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!baseDir) return;
    let gone = false;
    invoke<Folder>("list_notes", { from: baseDir }).then((f) => gone || setFolder(f), console.error);
    return () => void (gone = true);
  }, [baseDir]);

  const { url, open, nearby } = useMemo(() => {
    const words = plain(query).split(/\s+/).filter(Boolean);
    const match = (path: string) => words.every((w) => plain(path).includes(w));
    const paths = docs.flatMap((d) => d.path ?? []);
    const root = folder?.root ?? "";
    return {
      url: asUrl(query.trim()),
      open: paths.filter((p) => p !== docPath && match(basename(p))),
      nearby: (folder?.notes ?? []).filter((p) => p !== docPath && !paths.includes(p) && match(p.slice(root.length))).slice(0, MAX_SHOWN),
    };
  }, [docs, docPath, folder, query]);

  const files = [...open, ...nearby];
  const count = files.length + (url ? 1 : 0);
  const pick = (i: number) => {
    if (url && i === 0) return onPick(url, query.trim());
    const path = files[url ? i - 1 : i];
    if (path) onPick(linkTo(baseDir, path), bare(basename(path)));
  };

  useEffect(() => {
    list.current?.querySelector(".is-active")?.scrollIntoView({ block: "nearest" });
  }, [at]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown") setAt((i) => Math.min(i + 1, count - 1));
    else if (e.key === "ArrowUp") setAt((i) => Math.max(i - 1, 0));
    else if (e.key === "Enter") pick(at);
    else return;
    e.preventDefault();
  };

  const row = (i: number, name: string, where: string, Icon = FileText) => (
    <button
      key={`${where}/${name}`}
      type="button"
      className={`of-item ${i === at ? "is-active" : ""}`}
      title={where ? `${where}/${name}` : name}
      onMouseMove={() => setAt(i)}
      onClick={() => pick(i)}
    >
      <Icon size={14} strokeWidth={1.75} className="of-icon" />
      <span className="of-name">{name}</span>
      <span className="link-where">{where}</span>
    </button>
  );
  const section = (title: string, paths: string[], start: number, whereOf: (path: string) => string) =>
    paths.length > 0 && (
      <section className="sb-section">
        <div className="sb-head">
          <span className="sb-title">{title}</span>
          <span className="sb-count">{paths.length}</span>
        </div>
        {paths.map((p, i) => row(start + i, basename(p), whereOf(p)))}
      </section>
    );
  const first = url ? 1 : 0;

  return (
    <>
      <input
        ref={input}
        className="link-search"
        value={query}
        placeholder={t("link.search")}
        aria-label={t("link.search")}
        spellCheck={false}
        autoCorrect="off"
        autoCapitalize="off"
        onChange={(e) => {
          setQuery(e.target.value);
          setAt(0);
        }}
        onKeyDown={onKeyDown}
      />
      <div className="link-list" ref={list}>
        {url && <section className="sb-section">{row(0, url, "", Link)}</section>}
        {section(t("sidebar.openFiles"), open, first, () => "")}
        {folder && section(basename(folder.root), nearby, first + open.length, (p) => dirname(p).slice(folder.root.length + 1))}
        {count === 0 && <div className="link-none">{t("link.none")}</div>}
      </div>
    </>
  );
}
