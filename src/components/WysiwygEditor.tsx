import { useCallback, useEffect, useRef, useState } from "react";
import { CrepeBuilder } from "@milkdown/crepe/builder";
import { codeMirror } from "@milkdown/crepe/feature/code-mirror";
import { cursor } from "@milkdown/crepe/feature/cursor";
import { imageBlock } from "@milkdown/crepe/feature/image-block";
import { latex } from "@milkdown/crepe/feature/latex";
import { linkTooltip } from "@milkdown/crepe/feature/link-tooltip";
import { listItem } from "@milkdown/crepe/feature/list-item";
import { placeholder } from "@milkdown/crepe/feature/placeholder";
import { table } from "@milkdown/crepe/feature/table";
import { syntaxHighlighting } from "@codemirror/language";
import { editorViewCtx, remarkStringifyOptionsCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import { convertFileSrc } from "@tauri-apps/api/core";
import "katex/dist/katex.min.css";
import "@milkdown/crepe/theme/common/prosemirror.css";
import "@milkdown/crepe/theme/common/reset.css";
import "@milkdown/crepe/theme/common/code-mirror.css";
import "@milkdown/crepe/theme/common/cursor.css";
import "@milkdown/crepe/theme/common/image-block.css";
import "@milkdown/crepe/theme/common/link-tooltip.css";
import "@milkdown/crepe/theme/common/list-item.css";
import "@milkdown/crepe/theme/common/placeholder.css";
import "@milkdown/crepe/theme/common/table.css";
import { useDocs, type Doc } from "../app/store/docs";
import { useUi } from "../app/store/ui";
import { dirname } from "../lib/files";
import { codeLanguages } from "../lib/codeLanguages";
import { localFile } from "../lib/links";
import { highlight } from "../lib/codeTheme";
import { bulletOf, keepSyntax, splitFrontmatter } from "../lib/roundtrip";
import { translate } from "../i18n";
import { applyTool, readActive } from "../lib/richFormat";
import { FormatBar, NOTHING, sameTools, type Active, type ToolId } from "./FormatBar";

const warned = new Set<string>();

export function WysiwygEditor({ doc }: { doc: Doc }) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<CrepeBuilder | null>(null);
  const touched = useRef(false);
  const [active, setActive] = useState<Active>(NOTHING);

  useEffect(() => {
    const baseDir = doc.path ? dirname(doc.path) : null;
    let baseline: string | null = null;
    let disposed = false;
    const touch = () => (touched.current = true);
    const root = host.current!;
    const inputEvents = ["beforeinput", "paste", "drop", "mousedown", "keydown"] as const;
    inputEvents.forEach((ev) => root.addEventListener(ev, touch, true));

    const { head, body } = splitFrontmatter(doc.content);

    const crepe = new CrepeBuilder({ root, defaultValue: body })
      .addFeature(cursor)
      .addFeature(listItem)
      .addFeature(linkTooltip)
      .addFeature(imageBlock, {
        proxyDomURL: (url: string) =>
          !baseDir || /^(https?:|data:|asset:|blob:)/i.test(url)
            ? url
            : convertFileSrc(localFile(baseDir, url)),
      })
      .addFeature(placeholder, { text: translate("editor.placeholder"), mode: "doc" })
      .addFeature(codeMirror, { languages: codeLanguages, theme: syntaxHighlighting(highlight) })
      .addFeature(table)
      .addFeature(latex);
    editor.current = crepe;
    crepe.editor.config((ctx) =>
      ctx.update(remarkStringifyOptionsCtx, (options) => {
        const text = options.handlers?.text;
        return {
          ...options,
          bullet: bulletOf(body),
          handlers: { ...options.handlers, ...(text && { text: (...args: Parameters<typeof text>) => keepSyntax(text(...args)) }) },
        };
      }),
    );

    const showActive = (ctx: Ctx) => {
      if (disposed) return;
      const next = readActive(ctx);
      setActive((now) => (sameTools(now, next) ? now : next));
    };

    crepe.on((listener) => {
      listener.selectionUpdated(showActive);
      listener.updated(showActive);
      listener.markdownUpdated((_ctx, markdown) => {
        if (!touched.current || baseline === null || markdown === baseline) return;
        useDocs.getState().updateContent(doc.id, head + markdown);
        if (!warned.has(doc.id)) {
          warned.add(doc.id);
          useUi.getState().toast(translate("toast.editTidies"));
        }
      });
    });

    crepe.create().then(() => {
      if (disposed) return;
      baseline = crepe.getMarkdown();
    });

    return () => {
      disposed = true;
      editor.current = null;
      inputEvents.forEach((ev) => root.removeEventListener(ev, touch, true));
      crepe.destroy();
    };
  }, [doc.id]);

  const onTool = useCallback((id: ToolId, on: boolean, value: string, label: string) => {
    touched.current = true;
    editor.current?.editor.action((ctx) => {
      const view = ctx.get(editorViewCtx);
      view.focus();
      applyTool(ctx, view, id, on, value, label);
      setActive(readActive(ctx));
    });
  }, []);

  return (
    <>
      <FormatBar active={active} docPath={doc.path} onTool={onTool} />
      <div className="wysiwyg" ref={host} />
    </>
  );
}
