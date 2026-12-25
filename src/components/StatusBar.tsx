import { useDeferredValue, useMemo } from "react";
import { isDirty, type Doc } from "../app/store/docs";
import { useUi } from "../app/store/ui";
import { useSettings, type Mode } from "../app/store/settings";
import { Popover } from "./Popover";
import { useT, type Key } from "../i18n";

const MODE_LABEL: Record<Mode, Key> = {
  preview: "mode.preview",
  edit: "mode.edit",
  source: "mode.source",
  split: "mode.split",
  present: "mode.present",
};

const WORDS_PER_MINUTE = 230;

function stats(text: string) {
  const words = text.trim().match(/\S+/g)?.length ?? 0;
  return {
    words,
    chars: text.length,
    charsNoSpaces: text.replace(/\s/g, "").length,
    paragraphs: text.split(/\n\s*\n/).filter((p) => p.trim()).length,
    minutes: Math.max(1, Math.round(words / WORDS_PER_MINUTE)),
  };
}

export function StatusBar({ doc }: { doc: Doc | null }) {
  const cursor = useUi((s) => s.cursor);
  const status = useUi((s) => s.status) || "";
  const zoom = useSettings((s) => s.zoom);
  const mode = useSettings((s) => s.mode);
  const t = useT();

  const text = useDeferredValue(doc?.content ?? "");
  const s = useMemo(() => stats(text), [text]);

  if (!doc) {
    return (
      <footer className="status-bar">
        <span className="status-msg">{status || t("status.ready")}</span>
      </footer>
    );
  }

  return (
    <footer className="status-bar">
      <span className="status-mode">{t(MODE_LABEL[mode])}</span>
      <Popover
        className="stats-pop"
        up
        trigger={() => (
          <button className="status-stats-btn" title={t("status.statsTitle")}>
            {t("status.words", { count: s.words })} · {t("status.chars", { count: s.chars })} ·{" "}
            {t("status.readTime", { n: s.minutes })}
          </button>
        )}
      >
        {() => (
          <dl className="stats">
            <dt>{t("stats.words")}</dt><dd>{s.words.toLocaleString()}</dd>
            <dt>{t("stats.characters")}</dt><dd>{s.chars.toLocaleString()}</dd>
            <dt>{t("stats.charactersNoSpaces")}</dt><dd>{s.charsNoSpaces.toLocaleString()}</dd>
            <dt>{t("stats.paragraphs")}</dt><dd>{s.paragraphs.toLocaleString()}</dd>
            <dt>{t("stats.readingTime")}</dt><dd>{t("stats.minutes", { n: s.minutes })}</dd>
          </dl>
        )}
      </Popover>
      {cursor && (mode === "source" || mode === "split") && (
        <span className="status-stat" title={t("status.cursorTitle")}>
          {t("status.cursor", { line: cursor.line, col: cursor.col })}
        </span>
      )}
      <span className="spacer" />
      {isDirty(doc) ? (
        <span className="status-dirty">{t("status.unsaved")}</span>
      ) : (
        <span className="status-msg">{status || t("status.ready")}</span>
      )}
      {zoom !== 1 && <span className="status-stat" title={t("status.zoomTitle")}>{Math.round(zoom * 100)}%</span>}
    </footer>
  );
}
