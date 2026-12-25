import { memo, useEffect, useLayoutEffect, useRef } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { invoke } from "@tauri-apps/api/core";
import { jumpTo, openAt } from "../app/nav";
import { useUi } from "../app/store/ui";
import { translate } from "../i18n";
import { toggleTask } from "../lib/files";
import { resolvePath, splitHref } from "../lib/links";
import { renderMermaid } from "../render/diagrams";

export interface PreviewProps {
  html: string;
  tasks: boolean[];
  docId: string;
  source: string;
  baseDir: string | null;
  look: string;
}

function showBrokenImage(img: HTMLImageElement) {
  const raw = img.getAttribute("src") ?? "";
  const url = /^(asset:|https?:\/\/asset\.localhost)/.test(raw)
    ? decodeURIComponent(raw.replace(/^.*?localhost\//, ""))
    : raw;
  const card = document.createElement("span");
  card.className = "img-broken";
  card.title = url || "(no URL)";
  const name = document.createElement("span");
  name.className = "img-broken-name";
  name.textContent = img.alt || "Broken image";
  const where = document.createElement("span");
  where.className = "img-broken-url";
  where.textContent = url.split(/[\\/]/).pop() || "(no URL)";
  card.append(name, where);
  img.replaceWith(card);
}

export const Preview = memo(function Preview({ html, tasks, docId, source, baseDir, look }: PreviewProps) {
  const ref = useRef<HTMLElement>(null);

  const showTasks = () =>
    ref.current?.querySelectorAll<HTMLInputElement>("input[data-task]").forEach((box, i) => {
      box.checked = tasks[i];
    });
  useLayoutEffect(showTasks, [html, tasks]);

  const onTick = (box: HTMLInputElement) => {
    const index = Array.from(ref.current!.querySelectorAll("input[data-task]")).indexOf(box);
    if (!toggleTask(docId, source, Number(box.dataset.task), index, box.checked)) showTasks();
  };

  useEffect(() => {
    if (ref.current) void renderMermaid(ref.current);
  }, [html, look]);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const onError = (e: Event) => {
      if (e.target instanceof HTMLImageElement) showBrokenImage(e.target);
    };
    root.addEventListener("error", onError, true);
    return () => root.removeEventListener("error", onError, true);
  }, []);

  const onClick = async (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target instanceof HTMLInputElement && target.dataset.task !== undefined) return onTick(target);

    const copy = target.closest<HTMLButtonElement>(".code-copy");
    if (copy) {
      const code = copy.closest(".code-block")?.querySelector("code")?.textContent ?? "";
      await navigator.clipboard.writeText(code);
      copy.textContent = "Copied";
      copy.classList.add("is-copied");
      setTimeout(() => {
        copy.textContent = "Copy";
        copy.classList.remove("is-copied");
      }, 1200);
      return;
    }

    const wrap = target.closest<HTMLButtonElement>(".code-wrap");
    if (wrap) {
      const block = wrap.closest(".code-block");
      const globalWrap = document.documentElement.dataset.codeWrap === "on";
      block?.classList.toggle(globalWrap ? "is-unwrapped" : "is-wrapped");
      return;
    }

    const link = target.closest<HTMLAnchorElement>("a[href]");
    if (!link) return;
    e.preventDefault();
    const href = link.getAttribute("href") ?? "";
    if (/^(https?:|mailto:)/i.test(href)) return void openUrl(href);
    const { path, hash } = splitHref(href);
    if (!path) {
      const page = ref.current?.closest<HTMLElement>(".pane-scroll, .present-scroll");
      return page ? jumpTo(page, hash) : undefined;
    }
    const found = !baseDir && !path.startsWith("/")
      ? null
      : link.classList.contains("wikilink")
        ? await invoke<string | null>("find_note", { from: baseDir ?? "/", name: path }).catch(() => null)
        : resolvePath(baseDir ?? "/", path);
    if (found) await openAt(found, hash);
    else useUi.getState().toast(translate("toast.noteNotFound", { name: path }));
  };

  return (
    <article
      ref={ref}
      className="prose"
      onClick={onClick}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
});
