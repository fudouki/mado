import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { LanguageId } from "../../i18n";
import { FIRST_CUSTOM, PALETTES, customLook, isDark, type CustomTheme, type PaletteId } from "../../lib/themes";

export const THEMES = [
  { id: "system" },
  { id: "light" },
  { id: "dark" },
  { id: "high-contrast" },
  { id: "solarized" },
  { id: "one-dark-pro" },
  { id: "catppuccin" },
  { id: "neumann" },
  { id: "custom" },
] as const;

export const FONTS = [
  { id: "system", name: "System" },
  { id: "inter", name: "Inter" },
  { id: "lora", name: "Lora" },
  { id: "ioskeley", name: "Ioskeley Mono" },
  { id: "iosevka", name: "Iosevka" },
  { id: "maple", name: "Maple Mono" },
] as const;

export const WIDTHS = [
  { id: "narrow", name: "Narrow", px: 680 },
  { id: "comfortable", name: "Comfortable", px: 800 },
  { id: "full", name: "Full", px: 0 },
] as const;

export interface PdfOptions {
  paper: "letter" | "a4" | "legal";
  landscape: boolean;
  paginated: boolean;
  margin: "narrow" | "normal" | "wide";
}

export const PDF_MARGINS = { narrow: 0.5, normal: 0.75, wide: 1 } as const;

export const PREVIEW_PADS = ["compact", "normal", "roomy"] as const;
export type PreviewPad = (typeof PREVIEW_PADS)[number];

export const MODES = ["preview", "edit", "source", "split", "present"] as const;

export type ThemeId = (typeof THEMES)[number]["id"];
export type FontId = (typeof FONTS)[number]["id"];
export type WidthId = (typeof WIDTHS)[number]["id"];
export type Mode = (typeof MODES)[number];

const REPLACED_THEMES: Record<string, ThemeId> = { paper: "light", creamy: "light", nord: "one-dark-pro", dracula: "catppuccin" };
const REPLACED_FONTS: Record<string, FontId> = { "open-sans": "inter", "roboto-slab": "lora" };
const MAX_RECENT = 10;

interface SettingsState {
  theme: ThemeId;
  custom: CustomTheme;
  font: FontId;
  width: WidthId;
  mode: Mode;
  sidebarOpen: boolean;
  sidebarWidth: number;
  recent: string[];
  zoom: number;
  alwaysOnTop: boolean;
  autosave: boolean;
  splitPct: number;
  splitDir: "horizontal" | "vertical";
  previewPad: PreviewPad;
  wrapCode: boolean;
  showStatusBar: boolean;
  presentSize: number;
  presentSpacing: "normal" | "wide" | "relaxed";
  pdf: PdfOptions;
  language: LanguageId;
  setTheme: (theme: ThemeId) => void;
  setCustom: (custom: CustomTheme) => void;
  setFont: (font: FontId) => void;
  setWidth: (width: WidthId) => void;
  setMode: (mode: Mode) => void;
  toggleSidebar: () => void;
  setSidebarWidth: (px: number) => void;
  pushRecent: (path: string) => void;
  clearRecent: () => void;
  setZoom: (zoom: number) => void;
  setAlwaysOnTop: (on: boolean) => void;
  setAutosave: (on: boolean) => void;
  setSplitPct: (pct: number) => void;
  setSplitDir: (dir: "horizontal" | "vertical") => void;
  setPreviewPad: (pad: PreviewPad) => void;
  setWrapCode: (on: boolean) => void;
  setShowStatusBar: (on: boolean) => void;
  setPresentSize: (px: number) => void;
  setPresentSpacing: (spacing: "normal" | "wide" | "relaxed") => void;
  setPdf: (pdf: Partial<PdfOptions>) => void;
  setLanguage: (language: LanguageId) => void;
}

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      theme: "system",
      custom: FIRST_CUSTOM,
      font: "inter",
      width: "comfortable",
      mode: "preview",
      sidebarOpen: true,
      sidebarWidth: 240,
      recent: [],
      zoom: 1,
      alwaysOnTop: false,
      autosave: false,
      splitPct: 50,
      splitDir: "horizontal",
      previewPad: "normal",
      wrapCode: false,
      showStatusBar: true,
      presentSize: 20,
      presentSpacing: "normal",
      pdf: { paper: "a4", landscape: false, paginated: true, margin: "normal" },
      language: "system",
      setTheme: (theme) => set({ theme }),
      setCustom: (custom) => set({ custom }),
      setFont: (font) => set({ font }),
      setWidth: (width) => set({ width }),
      setMode: (mode) => set({ mode }),
      toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
      setSidebarWidth: (px) => set({ sidebarWidth: Math.round(Math.min(480, Math.max(180, px))) }),
      pushRecent: (path) =>
        set((s) => ({ recent: [path, ...s.recent.filter((p) => p !== path)].slice(0, MAX_RECENT) })),
      clearRecent: () => set({ recent: [] }),
      setZoom: (zoom) => set({ zoom: Math.round(Math.min(3, Math.max(0.5, zoom)) * 10) / 10 }),
      setAlwaysOnTop: (alwaysOnTop) => set({ alwaysOnTop }),
      setAutosave: (autosave) => set({ autosave }),
      setSplitPct: (pct) => set({ splitPct: Math.min(80, Math.max(20, pct)) }),
      setSplitDir: (splitDir) => set({ splitDir }),
      setPreviewPad: (previewPad) => set({ previewPad }),
      setWrapCode: (wrapCode) => set({ wrapCode }),
      setShowStatusBar: (showStatusBar) => set({ showStatusBar }),
      setPresentSize: (px) => set({ presentSize: Math.min(32, Math.max(14, px)) }),
      setPresentSpacing: (presentSpacing) => set({ presentSpacing }),
      setPdf: (pdf) => set((s) => ({ pdf: { ...s.pdf, ...pdf } })),
      setLanguage: (language) => set({ language }),
    }),
    {
      name: "mado-settings",
      version: 2,
      migrate: (saved) => {
        const settings = saved as SettingsState;
        return {
          ...settings,
          theme: REPLACED_THEMES[settings.theme] ?? settings.theme,
          font: REPLACED_FONTS[settings.font] ?? settings.font,
        };
      },
      partialize: ({ mode, ...rest }) => ({ ...rest, mode: mode === "present" ? "preview" : mode }),
    },
  ),
);

export function resolveTheme(theme: ThemeId, custom: CustomTheme, prefersDark: boolean) {
  if (theme === "custom") return customLook(custom);
  const id: PaletteId = theme !== "system" ? theme : prefersDark ? "dark" : "light";
  return { theme: id, base: isDark(PALETTES[id].bg) ? ("dark" as const) : ("light" as const), css: "" };
}

interface Appearance {
  look: ReturnType<typeof resolveTheme>;
  font: FontId;
  width: WidthId;
  previewPad: PreviewPad;
  wrapCode: boolean;
}

const customStyle = document.createElement("style");

export function applyAppearance({ look, font, width, previewPad, wrapCode }: Appearance) {
  const root = document.documentElement;
  root.dataset.theme = look.theme;
  root.dataset.themeBase = look.base;
  if (look.css) {
    customStyle.textContent = `[data-custom-theme]{${look.css}}`;
    if (!customStyle.isConnected) document.head.append(customStyle);
    root.dataset.customTheme = "";
  } else delete root.dataset.customTheme;
  if (font === "system") delete root.dataset.mdFont;
  else root.dataset.mdFont = font;
  const px = WIDTHS.find((w) => w.id === width)?.px ?? 800;
  root.style.setProperty("--md-content-max-width", px ? `${px}px` : "none");
  root.dataset.previewPad = previewPad;
  root.dataset.codeWrap = wrapCode ? "on" : "off";
}
