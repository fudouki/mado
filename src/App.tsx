import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { applyAppearance, resolveTheme, useSettings, type Mode } from "./app/store/settings";
import { isDirty, useActiveDoc, useDocs } from "./app/store/docs";
import { useUi } from "./app/store/ui";
import { docKey, goBack, goForward, positions, restorePosition, setPage } from "./app/nav";
import {
  closeDocSafely,
  dirname,
  drainPendingOpens,
  newFromClipboard,
  openPaths,
  openWithDialog,
  resolveUnsaved,
  saveDoc,
  syncFromDisk,
} from "./lib/files";
import { runExport, runExportAgain, type ExportFormat } from "./export";
import { prepareRenderer, renderPreview } from "./render/markdown";
import { Toolbar } from "./components/Toolbar";
import { Sidebar } from "./components/Sidebar";
import { StatusBar } from "./components/StatusBar";
import { Preview } from "./components/Preview";
import { Present } from "./components/Present";
import { FindBar } from "./components/FindBar";
import { PdfDialog } from "./components/PdfDialog";
import { menuLabels, translate, useT } from "./i18n";
import { IS_MAC } from "./lib/platform";
import { shortcutAction } from "./lib/shortcuts";

const SourceEditor = lazy(() => import("./components/SourceEditor").then((m) => ({ default: m.SourceEditor })));
const WysiwygEditor = lazy(() =>
  import("./components/WysiwygEditor").then((m) => ({ default: m.WysiwygEditor })),
);

const AUTOSAVE_DELAY_MS = 1000;

function usePrefersDark() {
  const query = useMemo(() => window.matchMedia("(prefers-color-scheme: dark)"), []);
  const [dark, setDark] = useState(query.matches);
  useEffect(() => {
    const onChange = (e: MediaQueryListEvent) => setDark(e.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, [query]);
  return dark;
}

function useFileIntake() {
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    const unlisteners = [
      listen("open-files-pending", () => drainPendingOpens()),
      getCurrentWebview().onDragDropEvent((e) => {
        const p = e.payload;
        if (p.type === "enter") setDragging(p.paths.length > 0);
        else if (p.type === "leave") setDragging(false);
        else if (p.type === "drop") {
          setDragging(false);
          openPaths(p.paths);
        }
      }),
    ];
    const patience = new Promise((resolve) => setTimeout(resolve, 200));
    void Promise.race([drainPendingOpens(), patience])
      .catch(console.error)
      .then(() => setTimeout(() => void getCurrentWindow().show()));
    return () => unlisteners.forEach((p) => p.then((off) => off()));
  }, []);
  return dragging;
}

function useScrollSpy(container: HTMLElement | null, deps: unknown[]) {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    if (!container) return;
    const headings = Array.from(
      container.querySelectorAll<HTMLElement>(".prose :is(h1,h2,h3,h4,h5,h6)[id]"),
    );
    let frame = 0;
    const update = () => {
      frame = 0;
      const top = container.getBoundingClientRect().top + 24;
      let lo = 0;
      let hi = headings.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (headings[mid].getBoundingClientRect().top <= top) lo = mid + 1;
        else hi = mid;
      }
      setActive(lo ? headings[lo - 1].id : null);
    };
    const onScroll = () => (frame ||= requestAnimationFrame(update));
    update();
    container.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      container.removeEventListener("scroll", onScroll);
    };
  }, [container, ...deps]);
  return active;
}

function useReadingPosition(container: HTMLElement | null, key: string | undefined) {
  useLayoutEffect(() => {
    if (!container || !key) return;
    setPage({ key, el: container });
    restorePosition(key, container);
    const onScroll = () => positions.set(key, container.scrollTop);
    container.addEventListener("scroll", onScroll, { passive: true });
    if (useSettings.getState().mode === "preview") container.focus({ preventScroll: true });
    return () => {
      setPage(null);
      container.removeEventListener("scroll", onScroll);
    };
  }, [container, key]);
}

function useNavigationKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const held = IS_MAC ? e.metaKey && !e.altKey : e.altKey && !e.metaKey;
      if (!held || e.ctrlKey || e.shiftKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
      if ((e.target as HTMLElement).closest("input:not([type=checkbox]), textarea, [contenteditable=true]")) return;
      e.preventDefault();
      void (e.key === "ArrowLeft" ? goBack() : goForward());
    };
    const onMouse = (e: MouseEvent) => {
      if (e.button !== 3 && e.button !== 4) return;
      e.preventDefault();
      void (e.button === 3 ? goBack() : goForward());
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mouseup", onMouse);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mouseup", onMouse);
    };
  }, []);
}

function useDiskSync() {
  const paths = useDocs(useShallow((s) => s.docs.flatMap((d) => d.path ?? [])));
  useEffect(() => {
    invoke("watch_files", { paths }).catch(console.error);
  }, [paths]);
  useEffect(() => {
    const off = listen<string>("file-changed", ({ payload }) => void syncFromDisk(payload));
    const onFocus = () => useDocs.getState().docs.forEach((d) => d.path && void syncFromDisk(d.path));
    window.addEventListener("focus", onFocus);
    return () => {
      void off.then((f) => f());
      window.removeEventListener("focus", onFocus);
    };
  }, []);
}

function useNativeSync() {
  const { recent, alwaysOnTop, zoom, language } = useSettings(
    useShallow((s) => ({ recent: s.recent, alwaysOnTop: s.alwaysOnTop, zoom: s.zoom, language: s.language })),
  );
  useEffect(() => {
    invoke("sync_menu", { recent, alwaysOnTop, labels: menuLabels() }).catch(console.error);
  }, [recent, alwaysOnTop, language]);
  useEffect(() => {
    getCurrentWindow().setAlwaysOnTop(alwaysOnTop).catch(console.error);
  }, [alwaysOnTop]);
  useEffect(() => {
    getCurrentWebview().setZoom(zoom).catch(console.error);
  }, [zoom]);
}

function useAutosave() {
  const autosave = useSettings((s) => s.autosave);
  const doc = useActiveDoc();
  const toast = useUi((s) => s.toast);
  useEffect(() => {
    if (!autosave || !doc?.path || !isDirty(doc)) return;
    const t = window.setTimeout(() => {
      const latest = useDocs.getState().docs.find((d) => d.id === doc.id);
      if (latest) saveDoc(latest, { quiet: true }).catch((err) => toast(translate("toast.autosaveFailed", { error: String(err) })));
    }, AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [autosave, doc, toast]);
}

function useCloseGuard() {
  useEffect(() => {
    const off = getCurrentWindow().onCloseRequested(async (e) => {
      const dirty = useDocs.getState().docs.filter(isDirty);
      if (dirty.length === 0) return;
      e.preventDefault();
      if (await resolveUnsaved(dirty)) await invoke("quit_app");
    });
    return () => void off.then((f) => f());
  }, []);
}

function SplitView({ source, preview }: { source: React.ReactNode; preview: React.ReactNode }) {
  const { splitPct, setSplitPct, splitDir } = useSettings();
  const box = useRef<HTMLDivElement>(null);
  const vertical = splitDir === "vertical";

  const startDrag = (e: React.PointerEvent) => {
    e.preventDefault();
    const rect = box.current!.getBoundingClientRect();
    const onMove = (ev: PointerEvent) =>
      setSplitPct(
        vertical
          ? ((ev.clientY - rect.top) / rect.height) * 100
          : ((ev.clientX - rect.left) / rect.width) * 100,
      );
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      document.body.classList.remove("is-resizing", "is-resizing-v");
    };
    document.body.classList.add(vertical ? "is-resizing-v" : "is-resizing");
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp, { once: true });
  };

  return (
    <div className={`split ${vertical ? "is-vertical" : ""}`} ref={box}>
      <div className="split-pane split-source" style={{ flexBasis: `${splitPct}%` }}>
        {source}
      </div>
      <div
        className="split-divider"
        title={translate("split.dividerTitle")}
        onPointerDown={startDrag}
        onDoubleClick={() => setSplitPct(50)}
      />
      {preview}
    </div>
  );
}

function useSettled(value: string) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), 250);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

export default function App() {
  const { theme, custom, font, width, previewPad, wrapCode, showStatusBar, mode, setMode, sidebarOpen, toggleSidebar } =
    useSettings();
  const prefersDark = usePrefersDark();
  const look = useMemo(() => resolveTheme(theme, custom, prefersDark), [theme, custom, prefersDark]);
  const settledCss = useSettled(look.css);
  const dragging = useFileIntake();
  const doc = useActiveDoc();
  const newDoc = useDocs((s) => s.newDoc);
  const { findOpen, setFindOpen, pdfDialogOpen, toasts, toast } = useUi(
    useShallow((s) => ({
      findOpen: s.findOpen,
      setFindOpen: s.setFindOpen,
      pdfDialogOpen: s.pdfDialogOpen,
      toasts: s.toasts,
      toast: s.toast,
    })),
  );
  const lastMode = useRef<Mode>("preview");
  const t = useT();
  const [scroller, setScroller] = useState<HTMLElement | null>(null);

  useNativeSync();
  useAutosave();
  useCloseGuard();
  useDiskSync();
  useNavigationKeys();

  useEffect(
    () => applyAppearance({ look, font, width, previewPad, wrapCode }),
    [look, font, width, previewPad, wrapCode],
  );
  useEffect(() => {
    invoke("save_look", { look: theme === "system" ? "" : `${look.theme} ${look.base}\n${settledCss}` }).catch(console.error);
  }, [theme, look.theme, look.base, settledCss]);
  useEffect(() => {
    if (mode !== "present") lastMode.current = mode;
    if (mode === "source" || mode === "edit") setFindOpen(false);
  }, [mode, setFindOpen]);

  const shown = useDeferredValue(doc);
  const content = shown?.content ?? "";
  const baseDir = shown?.path ? dirname(shown.path) : null;
  const [extrasLoaded, setExtrasLoaded] = useState(0);
  useEffect(() => {
    let live = true;
    void prepareRenderer(content)?.then(() => live && setExtrasLoaded((n) => n + 1));
    return () => void (live = false);
  }, [content]);
  const rendered = useMemo(
    () => renderPreview(content, baseDir),
    [content, baseDir, extrasLoaded],
  );
  useReadingPosition(scroller, shown ? docKey(shown) : undefined);
  const activeHeading = useScrollSpy(scroller, [rendered.html, mode]);

  const exitPresent = useCallback(() => setMode(lastMode.current), [setMode]);

  useEffect(() => {
    const saveFailed = (err: unknown) => toast(translate("toast.saveFailed", { error: String(err) }));
    const run = async (id: string) => {
      const s = useSettings.getState();
      const active = useDocs.getState().docs.find((d) => d.id === useDocs.getState().activeId);
      switch (id) {
        case "app:quit":
          if (await resolveUnsaved(useDocs.getState().docs)) await invoke("quit_app");
          return;
        case "file:new": return newDoc();
        case "file:new-clipboard": return newFromClipboard();
        case "file:open": return openWithDialog();
        case "file:save": return active && saveDoc(active).catch(saveFailed);
        case "file:save-as": return active && saveDoc(active, { forceDialog: true }).catch(saveFailed);
        case "file:close-tab": return active ? closeDocSafely(active) : getCurrentWindow().close();
        case "file:recent-clear": return s.clearRecent();
        case "file:export-again": return runExportAgain();
        case "file:copy-markdown":
          if (!active) return;
          await navigator.clipboard.writeText(active.content);
          return toast(translate("toast.copiedMarkdown"));
        case "edit:find":
          if (active && s.mode !== "source" && s.mode !== "edit") setFindOpen(true);
          return;
        case "view:back": return goBack();
        case "view:forward": return goForward();
        case "view:toggle-sidebar": return toggleSidebar();
        case "view:preview": case "view:edit": case "view:source": case "view:split": case "view:present":
          return setMode(id.slice(5) as Mode);
        case "view:actual-size": return s.setZoom(1);
        case "view:zoom-in": return s.setZoom(s.zoom + 0.1);
        case "view:zoom-out": return s.setZoom(s.zoom - 0.1);
        case "view:always-on-top": return s.setAlwaysOnTop(!s.alwaysOnTop);
        default:
          if (id.startsWith("file:recent:")) return openPaths([id.slice("file:recent:".length)]);
          if (id.startsWith("file:export:")) return runExport(id.slice("file:export:".length) as ExportFormat);
      }
    };

    const off = listen<string>("menu", ({ payload }) => void run(payload));

    const onKey = (e: KeyboardEvent) => {
      if (IS_MAC || !e.ctrlKey || e.metaKey) return;
      const id = shortcutAction(e, useSettings.getState().mode);
      if (!id) return;
      e.preventDefault();
      e.stopPropagation();
      void run(id);
    };
    if (!IS_MAC) window.addEventListener("keydown", onKey, true);

    return () => {
      void off.then((f) => f());
      window.removeEventListener("keydown", onKey, true);
    };
  }, [newDoc, setMode, toggleSidebar, setFindOpen, toast]);

  const page = { html: rendered.html, tasks: rendered.tasks, docId: shown?.id ?? "", source: content, baseDir, look: `${look.theme} ${look.base} ${settledCss} ${font}` };
  const preview = <Preview {...page} />;

  return (
    <div className="app">
      <Toolbar />

      <main className="main">
        {sidebarOpen && doc && <Sidebar headings={rendered.headings} activeHeading={activeHeading} />}

        <section className="editor-area">
          {!doc ? (
            <div className="empty-state">
              <div className="empty-mark">
                mado<span>.</span>
              </div>
              <p>{t("empty.text")}</p>
              <div className="empty-actions">
                <button className="btn-primary" onClick={newDoc}>{t("empty.newDocument")}</button>
                <button className="btn-secondary" onClick={openWithDialog}>{t("empty.openFile")}</button>
                <button className="btn-secondary" onClick={newFromClipboard}>{t("empty.paste")}</button>
              </div>
            </div>
          ) : mode === "edit" ? (
            <div className="source-pane">
              <Suspense fallback={<div className="loading">{t("editor.loading")}</div>}>
                <WysiwygEditor key={`${doc.id}:${doc.rev}`} doc={doc} />
              </Suspense>
            </div>
          ) : mode === "source" ? (
            <div className="source-pane">
              <Suspense fallback={null}>
                <SourceEditor key={doc.id} doc={doc} bar />
              </Suspense>
            </div>
          ) : mode === "split" ? (
            <SplitView
              source={
                <Suspense fallback={null}>
                  <SourceEditor key={doc.id} doc={doc} />
                </Suspense>
              }
              preview={
                <div className="split-pane pane-scroll" ref={setScroller} tabIndex={-1}>
                  <div className="doc doc-split">{preview}</div>
                </div>
              }
            />
          ) : (
            <div className="pane-scroll" ref={setScroller} tabIndex={-1}>
              <div className="doc">{preview}</div>
            </div>
          )}
          {findOpen && doc && mode !== "source" && mode !== "edit" && (
            <FindBar root={scroller?.querySelector<HTMLElement>(".prose") ?? null} version={rendered.html} />
          )}
        </section>
      </main>

      {showStatusBar && <StatusBar doc={doc} />}

      {mode === "present" && doc && (
        <Present page={page} startAt={activeHeading} onExit={exitPresent} />
      )}
      {pdfDialogOpen && doc && <PdfDialog />}
      {dragging && <div className="drop-hint" />}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast">{t.text}</div>
        ))}
      </div>
    </div>
  );
}
