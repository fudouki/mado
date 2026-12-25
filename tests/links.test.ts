import assert from "node:assert/strict";
import { test } from "node:test";
import { titleOf, unwrapMarkdown } from "../src/lib/clip.ts";
import { linkTo, localFile, parseWikiLink, resolvePath, splitHref } from "../src/lib/links.ts";
import { bulletOf, keepSyntax, splitFrontmatter } from "../src/lib/roundtrip.ts";
import { mix } from "../src/render/diagrams.ts";
import { renderMarkdown } from "../src/render/markdown.ts";

const html = (source: string) => renderMarkdown(source, null).html;

test("wiki links", () => {
  assert.deepEqual(parseWikiLink("Mi nota"), { href: "Mi%20nota.md", text: "Mi nota" });
  assert.deepEqual(parseWikiLink("a/b.md#Parte 1|ver"), { href: "a/b.md#Parte%201", text: "ver" });
  assert.deepEqual(parseWikiLink("#Aquí"), { href: "#Aqu%C3%AD", text: "Aquí" });
  assert.equal(parseWikiLink(" "), null);
  assert.match(html("See [[v1.2 plan|the plan]] and [[b]]."), /<a href="v1\.2%20plan\.md" class="wikilink">the plan<\/a> and <a href="b\.md" class="wikilink">b<\/a>\./);
});

test("not wiki links", () => {
  for (const source of ["`[[a]]`", "```\n[[a]]\n```", "![[a.png]]", "[[ ]]", "[[a]](https://x.y)", "$[[a]]$"]) {
    assert.doesNotMatch(html(source), /wikilink/, source);
  }
});

test("links from one file to another", () => {
  const dir = "/Users/me/notes/sub";
  assert.equal(linkTo(dir, "/Users/me/notes/sub/Año (1).md"), "Año%20%281%29.md");
  assert.equal(linkTo(dir, "/Users/me/notes/a b.md"), "../a%20b.md");
  assert.equal(linkTo(dir, "/Users/me/other/a.md"), "/Users/me/other/a.md");
  assert.equal(linkTo(null, "/x/a.md"), "/x/a.md");
  for (const file of ["/Users/me/notes/100% #1?.md", "/Users/me/notes/sub/x/ñ.md", "/tmp/z.md"]) {
    assert.equal(localFile(dir, linkTo(dir, file)), file);
  }
});

test("paths", () => {
  assert.equal(resolvePath("/a/b", "../c/./d.md"), "/a/c/d.md");
  assert.equal(resolvePath("/a/b", "/x/y.md"), "/x/y.md");
  assert.deepEqual(splitHref("my%20note.md#Una%20parte"), { path: "my note.md", hash: "Una parte" });
  assert.deepEqual(splitHref("100%.md"), { path: "100%.md", hash: "" });
});

test("clipboard text", () => {
  assert.equal(unwrapMarkdown("```markdown\n# Hi\n\n- a\n```\n"), "# Hi\n\n- a");
  assert.equal(unwrapMarkdown("````md\n```js\n1\n```\n````"), "```js\n1\n```");
  for (const same of ["# Hi", "```js\n1\n```", "```md\na\n```\ntext\n```md\nb\n```"]) assert.equal(unwrapMarkdown(same), same);
  assert.equal(titleOf("intro\n\n## **Plan** de `viaje`: [Roma](x)/Milán\n"), "Plan de viaje Roma Milán");
  assert.equal(titleOf("---\na: 1\n---\n\nHello there\nmore"), "Hello there");
  assert.equal(titleOf("***\n"), null);
  assert.ok(titleOf("palabra ".repeat(30))!.length <= 60);
});

test("edit mode keeps headers, links and callouts", () => {
  const head = "---\r\ntitle: a\r\n---\r\n\r\n";
  assert.deepEqual(splitFrontmatter(`${head}# T\n`), { head, body: "# T\n" });
  assert.equal(splitFrontmatter("text\n\n---\n\nmore\n\n---\n").head, "");
  assert.equal(keepSyntax("a \\[\\[my\\_note|x]] b"), "a [[my_note|x]] b");
  assert.equal(keepSyntax("\\[!NOTE]\nhi"), "[!NOTE]\nhi");
  assert.equal(keepSyntax("\\[a] \\*b"), "\\[a] \\*b");
  assert.equal(bulletOf("x\n\n* a\n- b"), "*");
});

test("diagram colours, long and short", () => {
  assert.equal(mix("#000000", "#ffffff", 0.5), "#808080");
  assert.equal(mix("#000", "#fff", 0), "#ffffff");
});
