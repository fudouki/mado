import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PALETTES, customLook, readHex, type CustomTheme, type PaletteId } from "../src/lib/themes.ts";

const css = readFileSync(new URL("../src/styles/tokens.css", import.meta.url), "utf8");
const block = (id: string) => css.match(new RegExp(`\\[data-theme="${id}"\\] \\{([^}]*)\\}`))![1];
const custom = (from: PaletteId, colors = {}): CustomTheme => ({ from, colors: { ...PALETTES[from], ...colors } });

test("the palettes match the style sheet", () => {
  for (const [id, colors] of Object.entries(PALETTES)) {
    const read = (name: string) => block(id).match(new RegExp(`--md-${name}: (#[0-9a-f]{6});`))?.[1];
    assert.deepEqual(
      { bg: read("bg"), fg: read("fg"), heading: read("heading") ?? read("fg"), accent: read("accent"), link: read("link"), code: read("code-fg") },
      colors,
      id,
    );
  }
});

test("an untouched copy looks exactly like the original", () => {
  for (const id of Object.keys(PALETTES) as PaletteId[]) assert.deepEqual([customLook(custom(id)).theme, customLook(custom(id)).css], [id, ""]);
});

test("one changed color leaves the rest alone", () => {
  const { css } = customLook(custom("neumann", { link: "#00ff00" }));
  assert.match(css, /--md-link:#00ff00/);
  assert.doesNotMatch(css, /--md-(bg|accent|code-fg)/);
});

test("a dark theme turned light gets light code colors and keeps every choice", () => {
  const look = customLook(custom("neumann", { bg: "#ffffff" }));
  assert.equal(look.theme, "light");
  assert.equal(look.base, "light");
  for (const part of ["--md-bg:#ffffff", "--md-fg:#cdd0d0", "--md-accent:#ff3d6e", "--md-link:#c3a6ff", "--md-code-fg:#ffa070"]) assert.ok(look.css.includes(part), part);
  assert.match(look.css, /^[\w\-#:;]+$/);
});

test("colors typed by hand", () => {
  assert.equal(readHex(" #ABC "), "#aabbcc");
  assert.equal(readHex("ff3d6e"), "#ff3d6e");
  assert.equal(readHex("#ff3d6"), null);
});
