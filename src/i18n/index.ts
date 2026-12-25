import { useCallback } from "react";
import { useSettings } from "../app/store/settings";
import { shortcut } from "../lib/platform";
import en from "./en";
import es from "./es";
import de from "./de";
import ja from "./ja";
import zh from "./zh";

export type MessageKey = keyof typeof en;
type PluralBase<K> = K extends `${infer B}_${"one" | "other"}` ? B : never;
export type Key = MessageKey | PluralBase<MessageKey>;
export type Vars = Record<string, string | number>;

const DICTS: Record<string, Partial<Record<MessageKey, string>>> = { en, es, de, ja, zh };

export const LANGUAGES = [
  { id: "system", name: "" },
  { id: "en", name: "English" },
  { id: "es", name: "Español" },
  { id: "de", name: "Deutsch" },
  { id: "ja", name: "日本語" },
  { id: "zh", name: "简体中文" },
] as const;

export type LanguageId = (typeof LANGUAGES)[number]["id"];

export function resolveLocale(language: string): string {
  const wanted = language === "system" ? navigator.language : language;
  const base = wanted.toLowerCase().split("-")[0];
  return base in DICTS ? base : "en";
}

function format(locale: string, key: Key, vars: Vars = {}): string {
  const dict = DICTS[locale];
  let id = key as string;
  if (typeof vars.count === "number") {
    const rule = new Intl.PluralRules(locale).select(vars.count) === "one" ? "one" : "other";
    id = `${key}_${rule}`;
  }
  const template = dict[id as MessageKey] ?? en[id as MessageKey] ?? id;
  return shortcut(template).replace(/\{(\w+)\}/g, (_, name: string) => {
    const v = vars[name];
    if (v === undefined) return `{${name}}`;
    return typeof v === "number" ? v.toLocaleString(locale) : v;
  });
}

export function translate(key: Key, vars?: Vars): string {
  return format(resolveLocale(useSettings.getState().language), key, vars);
}

export function useT() {
  const language = useSettings((s) => s.language);
  return useCallback((key: Key, vars?: Vars) => format(resolveLocale(language), key, vars), [language]);
}

export function menuLabels(): Record<string, string> {
  const locale = resolveLocale(useSettings.getState().language);
  const out: Record<string, string> = {};
  for (const key of Object.keys(en) as MessageKey[]) {
    if (key.startsWith("menu.")) out[key.slice(5)] = format(locale, key);
  }
  return out;
}
