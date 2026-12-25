import { syntaxTree } from "@codemirror/language";
import { EditorSelection, type ChangeSpec, type EditorState, type Line, type TransactionSpec } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";
import type { Active, ToolId } from "../components/FormatBar";

const INLINE = {
  bold: { node: "StrongEmphasis", mark: "**" },
  italic: { node: "Emphasis", mark: "*" },
  strike: { node: "Strikethrough", mark: "~~" },
  code: { node: "InlineCode", mark: "`" },
} as const;
type Inline = keyof typeof INLINE;

type LineKind = "h1" | "h2" | "h3" | "bullet" | "ordered" | "task" | "quote";

const LINE = /^(\s*(?:>[ \t]?)*\s*)(#{1,6}[ \t]+|[-*+][ \t]+\[[ xX]\][ \t]+|[-*+][ \t]+|\d+[.)][ \t]+)?/;

function kindOf(text: string): LineKind | null {
  const marker = LINE.exec(text)?.[2]?.trim() ?? "";
  if (/^#{1,3}$/.test(marker)) return `h${marker.length}` as LineKind;
  if (marker.endsWith("]")) return "task";
  if (/^[-*+]$/.test(marker)) return "bullet";
  return /^\d/.test(marker) ? "ordered" : null;
}

function around(state: EditorState, name: string): SyntaxNode | null {
  const { from, to, empty } = state.selection.main;
  for (const side of empty ? ([-1, 1] as const) : ([1] as const)) {
    for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(from, side); node; node = node.parent) {
      if (node.name === name && node.from <= from && node.to >= to) return node;
    }
  }
  return null;
}

export function readSource(state: EditorState): Active {
  const on = new Set<string>();
  for (const id of Object.keys(INLINE) as Inline[]) if (around(state, INLINE[id].node)) on.add(id);
  if (around(state, "Link")) on.add("link");
  if (around(state, "FencedCode")) {
    on.add("codeBlock");
    return on;
  }
  const text = state.doc.lineAt(state.selection.main.head).text;
  const kind = kindOf(text);
  if (kind) on.add(kind);
  if (/^\s*>/.test(text)) on.add("quote");
  return on;
}

function toggleInline(state: EditorState, id: Inline): TransactionSpec {
  const { node: name, mark } = INLINE[id];
  const node = around(state, name);
  if (node?.firstChild && node.lastChild) {
    const [open, close] = [node.firstChild, node.lastChild];
    return { changes: [{ from: open.from, to: open.to }, { from: close.from, to: close.to }] };
  }
  const { main } = state.selection;
  const m = mark.length;
  const run = (text: string) => [...text].findIndex((c) => c !== mark[0]);
  const line = state.doc.lineAt(main.head);
  const before = run([...state.sliceDoc(line.from, main.head)].reverse().join("") + " ");
  const after = run(state.sliceDoc(main.head, line.to) + " ");
  if (main.empty && before === after && (id === "italic" ? before % 2 === 1 : before >= m)) {
    return { changes: { from: main.head - m, to: main.head + m } };
  }
  let { from, to } = main.empty ? (state.wordAt(main.head) ?? main) : main;
  const text = state.sliceDoc(from, to);
  if (text.trim()) {
    from += text.length - text.trimStart().length;
    to -= text.length - text.trimEnd().length;
  }
  return {
    changes: [{ from, insert: mark }, { from: to, insert: mark }],
    selection: main.empty ? EditorSelection.cursor(main.head + m) : EditorSelection.range(from + m, to + m),
  };
}

function selectedLines(state: EditorState): Line[] {
  const { from, to } = state.selection.main;
  const lines: Line[] = [];
  for (let at = from; ; ) {
    const line = state.doc.lineAt(at);
    lines.push(line);
    if (line.to >= to) break;
    at = line.to + 1;
  }
  const filled = lines.filter((l) => l.text.trim());
  return filled.length ? filled : lines.slice(0, 1);
}

function toggleLines(state: EditorState, kind: LineKind): TransactionSpec {
  const lines = selectedLines(state);
  const changes: ChangeSpec[] = [];
  if (kind === "quote") {
    const quoted = lines.every((l) => /^\s*>/.test(l.text));
    for (const line of lines) {
      if (!quoted) changes.push({ from: line.from, insert: "> " });
      else changes.push({ from: line.from, to: line.from + /^\s*>[ \t]?/.exec(line.text)![0].length });
    }
  } else {
    const remove = lines.every((l) => kindOf(l.text) === kind);
    lines.forEach((line, i) => {
      const [, indent, marker = ""] = LINE.exec(line.text)!;
      const next = remove
        ? ""
        : kind === "ordered" ? `${i + 1}. ` : kind === "bullet" ? "- " : kind === "task" ? "- [ ] " : `${"#".repeat(Number(kind[1]))} `;
      const from = line.from + indent.length;
      changes.push({ from, to: from + marker.length, insert: next });
    });
  }
  const set = state.changes(changes);
  return { changes: set, selection: state.selection.map(set, 1) };
}

function insertBlock(state: EditorState, block: string, select: [number, number]): TransactionSpec {
  const line = state.doc.lineAt(state.selection.main.to);
  const blank = !line.text.trim();
  const from = blank ? line.from : line.to;
  const before = !blank ? "\n\n" : line.number > 1 && state.doc.line(line.number - 1).text.trim() ? "\n" : "";
  const next = line.number < state.doc.lines ? state.doc.line(line.number + 1).text : null;
  const after = next === null ? "\n" : next.trim() ? "\n" : "";
  const at = from + before.length;
  return {
    changes: { from, to: line.to, insert: before + block + after },
    selection: EditorSelection.range(at + select[0], at + select[1]),
  };
}

function toggleFence(state: EditorState): TransactionSpec {
  const node = around(state, "FencedCode");
  if (node) {
    const first = state.doc.lineAt(node.from);
    const last = state.doc.lineAt(node.to);
    const changes: ChangeSpec[] = [{ from: first.from, to: Math.min(first.to + 1, state.doc.length) }];
    if (last.number > first.number && /^\s*(`{3,}|~{3,})\s*$/.test(last.text)) changes.push({ from: last.from - (last.number > first.number + 1 ? 1 : 0), to: last.to });
    return { changes };
  }
  const { from, to, empty } = state.selection.main;
  const [first, last] = [state.doc.lineAt(from), state.doc.lineAt(to)];
  if (empty && !first.text.trim()) return insertBlock(state, "```\n\n```", [4, 4]);
  return { changes: [{ from: first.from, insert: "```\n" }, { from: last.to, insert: "\n```" }] };
}

function insertLink(state: EditorState, href: string, label: string): TransactionSpec {
  const link = around(state, "Link");
  if (link) {
    const marks = link.getChildren("LinkMark");
    if (marks.length >= 2) return { changes: [{ from: link.from, to: marks[0].to }, { from: marks[1].from, to: link.to }] };
  }
  const { from, to } = state.selection.main;
  const insert = `[${state.sliceDoc(from, to) || label.replace(/[[\]\\]/g, "\\$&")}](${href})`;
  return { changes: { from, to, insert }, selection: EditorSelection.cursor(from + insert.length) };
}

const TABLE = "|   |   |   |\n| --- | --- | --- |\n|   |   |   |\n|   |   |   |";

export function formatSource(state: EditorState, id: ToolId, value = "", label = value): TransactionSpec {
  switch (id) {
    case "bold": case "italic": case "strike": case "code": return toggleInline(state, id);
    case "link": return insertLink(state, value, label);
    case "codeBlock": return toggleFence(state);
    case "table": return insertBlock(state, TABLE, [2, 2]);
    case "image": return insertBlock(state, `![](${value})`, [2, 2]);
    case "rule": return insertBlock(state, "---", [3, 3]);
    default: return toggleLines(state, id);
  }
}
