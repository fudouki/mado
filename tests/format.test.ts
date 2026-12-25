import assert from "node:assert/strict";
import { test } from "node:test";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { EditorState } from "@codemirror/state";
import { formatSource, readSource } from "../src/lib/sourceFormat.ts";

function open(text: string) {
  const from = text.search(/[‸«]/);
  const to = text.includes("»") ? text.indexOf("»") - 1 : from;
  return EditorState.create({
    doc: text.replace(/[‸«»]/g, ""),
    selection: { anchor: from, head: to },
    extensions: markdown({ base: markdownLanguage }),
  });
}
function show(state: EditorState) {
  const { from, to } = state.selection.main;
  const doc = state.doc.toString();
  return from === to ? `${doc.slice(0, from)}‸${doc.slice(from)}` : `${doc.slice(0, from)}«${doc.slice(from, to)}»${doc.slice(to)}`;
}
const run = (text: string, id: Parameters<typeof formatSource>[1], value = "x") => {
  const state = open(text);
  return state.update(formatSource(state, id, value)).state;
};
const cases: [string, Parameters<typeof formatSource>[1], string][] = [
  ["a «bold » b", "bold", "a **«bold»**  b"],
  ["a wo‸rd b", "italic", "a *wo‸rd* b"],
  ["a **wo‸rd** b", "bold", "a wo‸rd b"],
  ["**«a»**", "italic", "***«a»***"],
  ["‸", "code", "`‸`"],
  ["a **‸**", "bold", "a ‸"],
  ["**‸**", "italic", "***‸***"],
  ["‸T", "h2", "## ‸T"],
  ["## T‸", "h2", "T‸"],
  ["- T‸", "h1", "# T‸"],
  ["«a\n\nb»", "ordered", "1. «a\n\n2. b»"],
  ["1. a‸\n2. b", "task", "- [ ] a‸\n2. b"],
  ["- [x] a‸", "task", "a‸"],
  ["> - a‸", "ordered", "> 1. a‸"],
  ["  - a‸", "bullet", "  a‸"],
  ["a‸", "quote", "> a‸"],
  ["> a‸", "quote", "a‸"],
  ["go ‸", "link", "go [x](x)‸"],
  ["go «there»", "link", "go [there](x)‸"],
  ["[a‸b](u)", "link", "a‸b"],
  ["a‸\nb", "rule", "a\n\n---‸\n\nb"],
  ["```js\nx‸\n```", "codeBlock", "x‸"],
  ["x‸", "codeBlock", "```\nx‸\n```"],
  ["a‸", "image", "a\n\n![‸](x)\n"],
];
for (const [before, id, after] of cases) {
  test(`${id}: ${JSON.stringify(before)}`, () => assert.equal(show(run(before, id)), after));
}
test("what the cursor is in", () => {
  assert.deepEqual([...readSource(open("> - [ ] a **b‸**"))].sort(), ["bold", "quote", "task"]);
  assert.deepEqual([...readSource(open("```\n# x‸\n```"))], ["codeBlock"]);
});
