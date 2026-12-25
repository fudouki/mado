import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

test("rehype-katex and the app share one KaTeX", () => {
  const ours = createRequire(import.meta.url);
  const theirs = createRequire(ours.resolve("rehype-katex"));
  assert.equal(theirs.resolve("katex"), ours.resolve("katex"));
});
