import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronRight,
  ClipboardCopy,
  Code,
  Columns2,
  Eye,
  FileCode,
  FileDown,
  FilePlus2,
  FileText,
  FileType,
  FileType2,
  Folder,
  Globe,
  PanelLeft,
  PenLine,
  Play,
  RotateCw,
  Save,
  Share,
  SlidersHorizontal,
} from "lucide-react";
import { MODES, type Mode, useSettings } from "../app/store/settings";
import { isDirty, useActiveDoc, useDocs } from "../app/store/docs";
import { openPaths, openWithDialog, saveDoc } from "../lib/files";
import { EXPORT_FORMATS, runExport, runExportAgain, useLastExport, type ExportFormat, type FormatMeta } from "../export";
import { useState } from "react";
import { useUi } from "../app/store/ui";
import { goBack, goForward, useNav } from "../app/nav";
import { Popover } from "./Popover";
import { useT, type Key } from "../i18n";
import { IS_MAC, shortcut } from "../lib/platform";
import { SettingsPanel } from "./SettingsPanel";

const ICON = { size: 16, strokeWidth: 1.75 } as const;

const MODE_META: Record<Mode, { icon: typeof Eye; label: Key }> = {
  preview: { icon: Eye, label: "mode.previewTitle" },
  edit: { icon: PenLine, label: "mode.editTitle" },
  source: { icon: Code, label: "mode.sourceTitle" },
  split: { icon: Columns2, label: "mode.splitTitle" },
  present: { icon: Play, label: "mode.presentTitle" },
};

const EXPORT_ICON: Partial<Record<ExportFormat, typeof Eye>> = {
  pdf: FileDown,
  html: Globe,
  docx: FileType2,
  "html-plain": FileCode,
  md: FileType,
  txt: FileText,
  epub: BookOpen,
};

const basename = (p: string) => p.split(/[\\/]/).pop() ?? p;
const HOME = /^\/Users\/[^/]+/;
const prettyDir = (p: string) => p.replace(/[\\/][^\\/]*$/, "").replace(HOME, "~");

function FileName() {
  const doc = useActiveDoc();
  const t = useT();
  if (!doc) return null;
  return (
    <span className="tb-filename" title={doc.path ?? doc.name} data-tauri-drag-region>
      {doc.name}
      {isDirty(doc) && <span className="tb-dirty-dot" title={t("toolbar.unsaved")} />}
    </span>
  );
}

function OpenMenu() {
  const { recent, clearRecent } = useSettings();
  const current = useActiveDoc()?.path;
  const t = useT();
  return (
    <Popover
      className="pop-wide"
      trigger={(open) => (
        <button className={`tb-icon ${open ? "is-active" : ""}`} title={t("toolbar.openTitle")} aria-label={t("toolbar.open")}>
          <Folder {...ICON} />
        </button>
      )}
    >
      {(close) => (
        <>
          <button className="pop-item" onClick={() => { close(); openWithDialog(); }}>
            <Folder size={15} strokeWidth={1.75} className="pop-icon" />
            <span className="pop-text">{t("open.file")}</span>
            <kbd>{shortcut("⌘O")}</kbd>
          </button>
          <div className="pop-sep" />
          <div className="pop-label">
            {t("open.recent")}
            {recent.length > 0 && (
              <button className="pop-link" onClick={clearRecent} title={t("open.clearTitle")}>
                {t("open.clear")}
              </button>
            )}
          </div>
          {recent.length === 0 && <div className="pop-empty">{t("open.noRecent")}</div>}
          {recent.map((path) => (
            <button
              key={path}
              className={`pop-item pop-recent ${path === current ? "is-current" : ""}`}
              title={path}
              onClick={() => { close(); openPaths([path]); }}
            >
              <span className="pop-rdot" />
              <span className="pop-rinfo">
                <span className="pop-rname">{basename(path)}</span>
                <span className="pop-rpath">{prettyDir(path)}</span>
              </span>
            </button>
          ))}
        </>
      )}
    </Popover>
  );
}

function ExportItem({ fmt, onPick }: { fmt: FormatMeta; onPick: () => void }) {
  const Icon = EXPORT_ICON[fmt.id] ?? FileCode;
  const t = useT();
  return (
    <button className="pop-item" onClick={() => { onPick(); runExport(fmt.id); }}>
      <Icon size={15} strokeWidth={1.75} className="pop-icon" />
      <span className="pop-text">
        {t(`format.${fmt.id}` as Key)}
        <span className="pop-sub">.{fmt.ext}</span>
      </span>
      {fmt.id === "pdf" && <kbd>{shortcut("⇧⌘P")}</kbd>}
    </button>
  );
}

function ExportMenu() {
  const doc = useActiveDoc();
  const toast = useUi((s) => s.toast);
  const last = useLastExport(doc?.id);
  const [showOther, setShowOther] = useState(false);
  const t = useT();
  return (
    <Popover
      trigger={(open) => (
        <button className={`tb-icon ${open ? "is-active" : ""}`} title={t("toolbar.exportTitle")} aria-label={t("toolbar.export")} disabled={!doc}>
          <Share {...ICON} />
        </button>
      )}
    >
      {(close) => (
        <>
          {EXPORT_FORMATS.filter((f) => !f.other).map((fmt, i) => (
            <span key={fmt.id}>
              {i === 3 && <div className="pop-sep" />}
              <ExportItem fmt={fmt} onPick={close} />
            </span>
          ))}
          <button
            className="pop-item"
            aria-expanded={showOther}
            onClick={(e) => {
              e.stopPropagation();
              setShowOther((v) => !v);
            }}
          >
            <ChevronRight size={15} strokeWidth={1.75} className={`pop-icon pop-chev ${showOther ? "is-open" : ""}`} />
            <span className="pop-text">{t("export.other")}</span>
          </button>
          {showOther && (
            <div className="pop-nested">
              {EXPORT_FORMATS.filter((f) => f.other).map((fmt) => (
                <ExportItem key={fmt.id} fmt={fmt} onPick={close} />
              ))}
            </div>
          )}
          <div className="pop-sep" />
          <button
            className="pop-item"
            disabled={!last}
            title={last ? t("export.againTitle", { format: last.format.toUpperCase(), path: last.path }) : t("export.againFirst")}
            onClick={() => { close(); runExportAgain(); }}
          >
            <RotateCw size={15} strokeWidth={1.75} className="pop-icon" />
            <span className="pop-text">
              {t("export.again")}
              {last && <span className="pop-sub">{basename(last.path)}</span>}
            </span>
            <kbd>{shortcut("⌥⌘E")}</kbd>
          </button>
          <button
            className="pop-item"
            onClick={async () => {
              close();
              if (!doc) return;
              await navigator.clipboard.writeText(doc.content);
              toast(t("toast.copiedMarkdown"));
            }}
          >
            <ClipboardCopy size={15} strokeWidth={1.75} className="pop-icon" />
            <span className="pop-text">{t("export.copyMarkdown")}</span>
          </button>
        </>
      )}
    </Popover>
  );
}

function ModeSwitch() {
  const { mode, setMode } = useSettings();
  const t = useT();
  return (
    <div className="mode-sw" role="tablist" aria-label={t("toolbar.viewMode")}>
      {MODES.map((m) => {
        const { icon: Icon, label } = MODE_META[m];
        return (
          <button
            key={m}
            role="tab"
            aria-selected={mode === m}
            aria-label={t(label)}
            className={`tb-icon ${mode === m ? "is-active" : ""}`}
            title={t(label)}
            onClick={() => setMode(m)}
          >
            <Icon {...ICON} />
          </button>
        );
      })}
    </div>
  );
}

function History() {
  const back = useNav((s) => s.back.length > 0);
  const forward = useNav((s) => s.forward.length > 0);
  const t = useT();
  if (!back && !forward) return null;
  return (
    <div className="tb-history">
      <button className="tb-icon" title={`${t("menu.back")} (${IS_MAC ? "⌥⌘←" : "Alt+←"})`} aria-label={t("menu.back")} disabled={!back} onClick={goBack}>
        <ArrowLeft {...ICON} />
      </button>
      <button className="tb-icon" title={`${t("menu.forward")} (${IS_MAC ? "⌥⌘→" : "Alt+→"})`} aria-label={t("menu.forward")} disabled={!forward} onClick={goForward}>
        <ArrowRight {...ICON} />
      </button>
    </div>
  );
}

export function Toolbar() {
  const { sidebarOpen, toggleSidebar } = useSettings();
  const doc = useActiveDoc();
  const newDoc = useDocs((s) => s.newDoc);
  const t = useT();

  return (
    <div className="toolbar" data-tauri-drag-region>
      <button
        className="tb-icon"
        title={`${t("toolbar.toggleSidebar")} (${IS_MAC ? "⌃⌘S" : "Ctrl+\\"})`}
        aria-label={t("toolbar.toggleSidebar")}
        aria-pressed={sidebarOpen}
        onClick={toggleSidebar}
      >
        <PanelLeft {...ICON} />
      </button>
      <button className="tb-icon" title={t("toolbar.newTitle")} aria-label={t("toolbar.new")} onClick={newDoc}>
        <FilePlus2 {...ICON} />
      </button>
      <OpenMenu />
      <ExportMenu />
      {doc && (isDirty(doc) || doc.path === null) && (
        <button className="tb-icon" title={t("toolbar.saveTitle")} aria-label={t("toolbar.save")} onClick={() => saveDoc(doc)}>
          <Save {...ICON} />
        </button>
      )}
      <History />

      <span className="tb-spacer" data-tauri-drag-region />
      <FileName />

      <ModeSwitch />

      <Popover
        align="right"
        className="settings-pop"
        trigger={(open) => (
          <button className={`tb-icon tb-settings ${open ? "is-active" : ""}`} title={t("toolbar.settings")}>
            <SlidersHorizontal {...ICON} />
          </button>
        )}
      >
        {() => <SettingsPanel />}
      </Popover>
    </div>
  );
}
