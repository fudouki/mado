import type { Ctx } from "@milkdown/kit/ctx";
import { commandsCtx, editorViewCtx } from "@milkdown/kit/core";
import { imageBlockSchema } from "@milkdown/kit/component/image-block";
import {
  addBlockTypeCommand, blockquoteSchema, bulletListSchema, codeBlockSchema, emphasisSchema, headingSchema, hrSchema,
  inlineCodeSchema, linkSchema, listItemSchema, orderedListSchema, paragraphSchema, setBlockTypeCommand, strongSchema,
} from "@milkdown/kit/preset/commonmark";
import { insertTableCommand, strikethroughSchema } from "@milkdown/kit/preset/gfm";
import { lift, toggleMark, wrapIn } from "@milkdown/kit/prose/commands";
import type { MarkType, Node } from "@milkdown/kit/prose/model";
import { liftListItem, wrapInList } from "@milkdown/kit/prose/schema-list";
import { TextSelection, type EditorState } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import type { Active, ToolId } from "../components/FormatBar";

type ListKind = "bullet" | "ordered" | "task";

function markOn(state: EditorState, type: MarkType): boolean {
  const { from, to, empty, $from } = state.selection;
  if (empty) return !!type.isInSet(state.storedMarks ?? $from.marks());
  return state.doc.rangeHasMark(from, to, type);
}

function listAround(ctx: Ctx, state: EditorState) {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    const ordered = node.type === orderedListSchema.type(ctx);
    if (!ordered && node.type !== bulletListSchema.type(ctx)) continue;
    const task = $from.node(depth + 1)?.attrs.checked != null;
    const kind: ListKind = task ? "task" : ordered ? "ordered" : "bullet";
    return { node, pos: $from.before(depth), kind };
  }
  return null;
}

const inside = (state: EditorState, name: string) => {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) if ($from.node(depth).type.name === name) return true;
  return false;
};

export function readActive(ctx: Ctx): Active {
  const { state } = ctx.get(editorViewCtx);
  const on = new Set<string>();
  if (!state) return on;
  const block = state.selection.$from.parent;
  if (block.type === headingSchema.type(ctx)) on.add(`h${block.attrs.level}`);
  if (block.type === codeBlockSchema.type(ctx)) on.add("codeBlock");
  if (markOn(state, strongSchema.type(ctx))) on.add("bold");
  if (markOn(state, emphasisSchema.type(ctx))) on.add("italic");
  if (markOn(state, strikethroughSchema.type(ctx))) on.add("strike");
  if (markOn(state, inlineCodeSchema.type(ctx))) on.add("code");
  if (markOn(state, linkSchema.type(ctx))) on.add("link");
  if (inside(state, blockquoteSchema.type(ctx).name)) on.add("quote");
  const list = listAround(ctx, state);
  if (list) on.add(list.kind);
  return on;
}

function toggleBlock(ctx: Ctx, on: boolean, type: Parameters<typeof wrapIn>[0], attrs?: object) {
  ctx.get(commandsCtx).call(setBlockTypeCommand.key, on ? { nodeType: paragraphSchema.type(ctx) } : { nodeType: type, attrs });
}

function toggleList(ctx: Ctx, view: EditorView, kind: ListKind) {
  const listType = (kind === "ordered" ? orderedListSchema : bulletListSchema).type(ctx);
  const itemType = listItemSchema.type(ctx);
  const current = listAround(ctx, view.state);
  if (current?.kind === kind) return void liftListItem(itemType)(view.state, view.dispatch);
  if (!current && !wrapInList(listType)(view.state, view.dispatch)) return;

  const list = listAround(ctx, view.state);
  if (!list) return;
  const tr = view.state.tr;
  if (list.node.type !== listType) tr.setNodeMarkup(list.pos, listType);
  list.node.forEach((item: Node, offset: number, i: number) => {
    const ordered = kind === "ordered";
    tr.setNodeMarkup(list.pos + 1 + offset, undefined, {
      ...item.attrs,
      checked: kind === "task" ? (item.attrs.checked ?? false) : null,
      listType: ordered ? "ordered" : "bullet",
      label: ordered ? `${i + 1}.` : "•",
    });
  });
  view.dispatch(tr);
}

function link(view: EditorView, type: MarkType, href: string, label: string) {
  const { from, to, empty } = view.state.selection;
  const { tr } = view.state;
  if (empty) tr.insertText(label, from);
  const end = empty ? from + label.length : to;
  tr.addMark(from, end, type.create({ href }));
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, end)).removeStoredMark(type));
}

function unlink(view: EditorView, type: MarkType) {
  const { from, to, empty, $from } = view.state.selection;
  let [start, end] = [from, to];
  const here = type.isInSet($from.marks());
  if (empty && here) {
    const linked = (i: number) => !!$from.parent.maybeChild(i)?.marks.some((m) => m.eq(here));
    let first = linked($from.index()) ? $from.index() : $from.index() - 1;
    let last = first;
    while (linked(first - 1)) first--;
    while (linked(last + 1)) last++;
    start = $from.posAtIndex(first);
    end = $from.posAtIndex(last + 1);
  }
  view.dispatch(view.state.tr.removeMark(start, end, type).removeStoredMark(type));
}

const mark = (view: EditorView, type: MarkType) => void toggleMark(type)(view.state, view.dispatch);

export function applyTool(ctx: Ctx, view: EditorView, id: ToolId, on: boolean, value: string, label: string) {
  const commands = ctx.get(commandsCtx);
  switch (id) {
    case "h1": case "h2": case "h3":
      return toggleBlock(ctx, on, headingSchema.type(ctx), { level: Number(id[1]) });
    case "bold": return mark(view, strongSchema.type(ctx));
    case "italic": return mark(view, emphasisSchema.type(ctx));
    case "strike": return mark(view, strikethroughSchema.type(ctx));
    case "code": return mark(view, inlineCodeSchema.type(ctx));
    case "link": return on ? unlink(view, linkSchema.type(ctx)) : link(view, linkSchema.type(ctx), value, label);
    case "bullet": case "ordered": case "task": return toggleList(ctx, view, id);
    case "quote": return void (on ? lift : wrapIn(blockquoteSchema.type(ctx)))(view.state, view.dispatch);
    case "codeBlock": return toggleBlock(ctx, on, codeBlockSchema.type(ctx));
    case "table": return void commands.call(insertTableCommand.key, { row: 3, col: 3 });
    case "image": return void commands.call(addBlockTypeCommand.key, { nodeType: imageBlockSchema.type(ctx), attrs: { src: value } });
    case "rule": return void commands.call(addBlockTypeCommand.key, { nodeType: hrSchema.type(ctx) });
  }
}
