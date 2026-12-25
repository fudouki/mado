import { useCallback, useEffect, useRef, useState } from "react";
import { EditorState } from "@codemirror/state";
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  keymap,
  placeholder,
} from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { syntaxHighlighting, indentOnInput, bracketMatching } from "@codemirror/language";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { highlightSelectionMatches, search, searchKeymap } from "@codemirror/search";
import { useDocs, type Doc } from "../app/store/docs";
import { useUi } from "../app/store/ui";
import { translate } from "../i18n";
import { codeLanguages } from "../lib/codeLanguages";
import { highlight } from "../lib/codeTheme";
import { formatSource, readSource } from "../lib/sourceFormat";
import { FormatBar, NOTHING, sameTools, type Active, type ToolId } from "./FormatBar";

const theme = EditorView.theme({
  "&": {
    height: "100%",
    color: "var(--md-fg)",
    backgroundColor: "transparent",
    fontSize: "14px",
  },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": {
    fontFamily: "var(--md-font-mono)",
    lineHeight: "1.75",
    overflow: "auto",
  },
  ".cm-content": {
    maxWidth: "var(--md-source-max-width, var(--md-content-max-width))",
    margin: "0 auto",
    padding: "var(--md-source-pad, 40px 56px 120px)",
    caretColor: "var(--md-accent)",
  },
  ".cm-line": { padding: "0" },
  ".cm-cursor": { borderLeft: "2px solid var(--md-accent)" },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
    backgroundColor: "var(--md-selection) !important",
  },
  ".cm-activeLine": { backgroundColor: "color-mix(in srgb, var(--md-fg) 3%, transparent)" },
  ".cm-selectionMatch": { backgroundColor: "var(--md-search-hit-bg)" },
  ".cm-searchMatch": { backgroundColor: "var(--md-search-hit-bg)", borderRadius: "2px" },
  ".cm-searchMatch-selected": { backgroundColor: "var(--md-search-hit-active-bg)" },
  ".cm-placeholder": { color: "var(--md-fg-subtle)" },
  ".cm-panels": {
    backgroundColor: "var(--md-bg-elevated)",
    color: "var(--md-fg)",
    borderColor: "var(--md-border) !important",
  },
});

const format = (id: ToolId) => (view: EditorView) => {
  view.dispatch(formatSource(view.state, id), { userEvent: "input", scrollIntoView: true });
  return true;
};

const formatKeys = [
  { key: "Mod-b", run: format("bold") },
  { key: "Mod-i", run: format("italic") },
  { key: "Mod-e", run: format("code") },
  { key: "Mod-Alt-1", run: format("h1") },
  { key: "Mod-Alt-2", run: format("h2") },
  { key: "Mod-Alt-3", run: format("h3") },
];

export function SourceEditor({ doc, bar = false }: { doc: Doc; bar?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView>(null);
  const [active, setActive] = useState<Active>(NOTHING);

  useEffect(() => {
    const { updateContent } = useDocs.getState();
    const { setCursor } = useUi.getState();
    const reportCursor = (state: EditorState) => {
      const pos = state.selection.main.head;
      const line = state.doc.lineAt(pos);
      setCursor({ line: line.number, col: pos - line.from + 1 });
      if (!bar) return;
      const next = readSource(state);
      setActive((now) => (sameTools(now, next) ? now : next));
    };

    const state = EditorState.create({
      doc: doc.content,
      extensions: [
        history(),
        drawSelection(),
        highlightActiveLine(),
        indentOnInput(),
        bracketMatching(),
        highlightSelectionMatches(),
        search({ top: true }),
        EditorView.lineWrapping,
        placeholder(translate("source.placeholder")),
        markdown({ base: markdownLanguage, codeLanguages }),
        syntaxHighlighting(highlight),
        theme,
        keymap.of([...formatKeys, ...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) updateContent(doc.id, u.state.doc.toString());
          if (u.docChanged || u.selectionSet) reportCursor(u.state);
        }),
      ],
    });
    view.current = new EditorView({ state, parent: host.current! });
    view.current.focus();
    reportCursor(state);
    return () => {
      view.current?.destroy();
      view.current = null;
      setCursor(null);
    };
  }, [doc.id]);

  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const old = v.state.doc.toString();
    const next = doc.content;
    if (old === next) return;
    let from = 0;
    while (from < old.length && from < next.length && old[from] === next[from]) from++;
    let to = old.length;
    let end = next.length;
    while (to > from && end > from && old[to - 1] === next[end - 1]) (to--, end--);
    v.dispatch({ changes: { from, to, insert: next.slice(from, end) } });
  }, [doc.content]);

  const onTool = useCallback((id: ToolId, _on: boolean, value: string, label: string) => {
    const v = view.current;
    if (!v) return;
    v.dispatch(formatSource(v.state, id, value, label), { userEvent: "input", scrollIntoView: true });
    v.focus();
  }, []);

  return (
    <>
      {bar && <FormatBar active={active} docPath={doc.path} onTool={onTool} />}
      <div className="source-editor" ref={host} />
    </>
  );
}
