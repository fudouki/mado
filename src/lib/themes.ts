export const THEME_COLORS = ["bg", "fg", "heading", "accent", "link", "code"] as const;
export type ThemeColor = (typeof THEME_COLORS)[number];
export type Palette = Record<ThemeColor, string>;

const palette = (bg: string, fg: string, heading: string, accent: string, link: string, code: string): Palette => ({
  bg, fg, heading, accent, link, code,
});

export const PALETTES = {
  light: palette("#ffffff", "#0f172a", "#0f172a", "#06b6d4", "#1d4ed8", "#0f172a"),
  dark: palette("#0f172a", "#e2e8f0", "#e2e8f0", "#22d3ee", "#60a5fa", "#e2e8f0"),
  "high-contrast": palette("#ffffff", "#000000", "#000000", "#0b5bd3", "#0b5bd3", "#000000"),
  solarized: palette("#002b36", "#93a1a1", "#93a1a1", "#268bd2", "#268bd2", "#2aa198"),
  "one-dark-pro": palette("#282c34", "#abb2bf", "#e06c75", "#61afef", "#61afef", "#98c379"),
  catppuccin: palette("#1e1e2e", "#cdd6f4", "#cba6f7", "#cba6f7", "#89b4fa", "#fab387"),
  neumann: palette("#0b0d0e", "#cdd0d0", "#f4f5f5", "#ff3d6e", "#c3a6ff", "#ffa070"),
};
export type PaletteId = keyof typeof PALETTES;

export interface CustomTheme {
  from: PaletteId;
  colors: Palette;
}

export const FIRST_CUSTOM: CustomTheme = {
  from: "neumann",
  colors: palette("#10231c", "#cdd0d0", "#7ae582", "#ffd166", "#c3a6ff", "#ffa070"),
};

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

export function blend(a: string, b: string, share: number): string {
  const [x, y] = [channels(a), channels(b)];
  return `#${x.map((v, i) => Math.round(v * share + y[i] * (1 - share)).toString(16).padStart(2, "0")).join("")}`;
}

export function isDark(hex: string): boolean {
  const [r, g, b] = channels(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b < 128;
}

export function readHex(text: string): string | null {
  const hex = text.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{6}$/.test(hex)) return `#${hex}`;
  return /^[0-9a-f]{3}$/.test(hex) ? `#${hex.replace(/./g, "$&$&")}` : null;
}

export function customLook({ from, colors }: CustomTheme) {
  const { bg, fg, heading, accent, link, code } = colors;
  const base: "light" | "dark" = isDark(bg) ? "dark" : "light";
  const theme: PaletteId = isDark(PALETTES[from].bg) === isDark(bg) ? from : base;
  const start = PALETTES[theme];
  const changed = (...names: ThemeColor[]) => names.some((n) => colors[n] !== start[n]);
  const vars: Record<string, string> = {};
  if (changed("bg", "fg")) {
    const soft = blend(fg, bg, 0.07);
    Object.assign(vars, {
      bg, fg,
      "bg-toolbar": bg,
      "bg-titlebar": soft,
      "bg-elevated": soft,
      "code-bg": soft,
      "table-header-bg": soft,
      "fg-muted": blend(fg, bg, 0.7),
      "fg-subtle": blend(fg, bg, 0.5),
      border: blend(fg, bg, 0.17),
      "border-subtle": blend(fg, bg, 0.1),
      "border-strong": blend(fg, bg, 0.3),
      "table-rule": blend(fg, bg, 0.13),
    });
  }
  if (changed("fg", "heading")) vars.heading = heading;
  if (changed("accent")) {
    Object.assign(vars, {
      accent,
      "accent-dark": accent,
      "accent-tint": `${accent}26`,
      "accent-ring": `${accent}73`,
      "blockquote-border": accent,
      marker: accent,
    });
  }
  if (changed("bg", "accent")) vars.selection = blend(accent, bg, 0.32);
  if (changed("link")) Object.assign(vars, { link, "link-hover": blend(link, fg, 0.7) });
  if (changed("fg", "code")) vars["code-fg"] = code;
  const css = Object.entries(vars).map(([name, value]) => `--md-${name}:${value}`).join(";");
  return { theme, base, css };
}
