import assert from "node:assert/strict";
import { test } from "node:test";
import { renderMarkdown, renderPreview, setTask } from "../src/render/markdown.ts";

const offsets = (html: string) => [...html.matchAll(/data-task="(\d+)"/g)].map((m) => Number(m[1]));

function check(name: string, source: string, expected: boolean[]) {
  test(name, () => {
    const { html, tasks } = renderPreview(source, null);
    const at = offsets(html);
    assert.deepEqual(tasks, expected);
    assert.equal(at.length, expected.length);
    at.forEach((offset, i) => {
      const next = setTask(source, source, offset, i, !tasks[i]);
      assert.equal(next, source.slice(0, offset + 1) + (tasks[i] ? " " : "x") + source.slice(offset + 2));
      const after = renderMarkdown(next!, null, { interactive: true });
      assert.deepEqual(after.tasks, tasks.map((t, j) => (j === i ? !t : t)));
      assert.equal(after.html, html, "ticking must not change the HTML");
    });
  });
}

check("all marker styles", "- [ ] a\n* [x] b\n+ [X] c\n\n1. [ ] d\n2) [x] e\n", [false, true, true, false, true]);
check("nested and loose", "- [ ] a\n  - [x] b\n\n    more\n\n- [ ] c\n", [false, true, false]);
check("CRLF line endings", "# T\r\n\r\n- [ ] a\r\n- [x] b\r\n", [false, true]);
check("byte order mark", "\uFEFF- [ ] a\n- [x] b\n", [false, true]);
check("emoji, accents and tabs", "👩‍👩‍👧 ñandú\n\n-\t[ ] a 🎉\n\t- [x] b\n", [false, true]);
check("inside quotes and callouts", "> [!NOTE]\n> - [ ] a\n>   - [x] b\n\n> - [ ] c\n", [false, true, false]);
check("after frontmatter", "---\ntodo: '- [ ] no'\n---\n\n- [ ] a\n", [false]);
check("code, links and escapes are not tasks", "```\n- [ ] no\n```\n\n    - [ ] no\n\n- [link](x)\n- \\[ ] no\n- `[ ]` no\n- [ ] a [x] b\n", [false]);
check("raw HTML checkboxes don't shift the others", '<input type="checkbox">\n\n<ul><li data-task="3"><input type="checkbox"> no</li></ul>\n\n- [ ] a\n- [x] b\n', [false, true]);
check("duplicated text", "- [ ] same\n- [ ] same\n- [x] same\n", [false, false, true]);
check("in a footnote", "text[^1]\n\n[^1]:\n    - [ ] a\n", [false]);

test("a click on an outdated view changes nothing", () => {
  assert.equal(setTask("new\n\n- [ ] a\n", "- [ ] a\n", 2, 0, true), null);
  assert.equal(setTask("- [ ] b\n", "- [ ] a\n", 2, 0, true), null);
});

test("quick successive ticks all land", () => {
  const rendered = "- [ ] a\n- [ ] b\n";
  const once = setTask(rendered, rendered, 2, 0, true)!;
  assert.equal(setTask(once, rendered, 10, 1, true), "- [x] a\n- [x] b\n");
});

test("exports keep static checkboxes", () => {
  const { html } = renderMarkdown("- [x] a\n", null);
  assert.match(html, /<input type="checkbox" checked disabled>/);
  assert.doesNotMatch(html, /data-task/);
});
