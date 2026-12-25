import { useEffect, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useUi } from "../app/store/ui";
import { LANGUAGES, useT, type Key } from "../i18n";
import { useThemes } from "../app/themes";
import { ThemeWindow } from "./ThemeWindow";
import { CustomThemeEditor } from "./CustomThemeEditor";
import { ChevronRight, Code, Columns2, Eye, PenLine, Rows2 } from "lucide-react";
import {
  FONTS,
  PREVIEW_PADS,
  WIDTHS,
  useSettings,
  type Mode,
} from "../app/store/settings";

const VIEW_TILES: { mode: Mode; icon: typeof Eye }[] = [
  { mode: "preview", icon: Eye },
  { mode: "edit", icon: PenLine },
  { mode: "source", icon: Code },
  { mode: "split", icon: Columns2 },
];

function Section({ title, defaultOpen = false, children }: { title: string; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={`sp-acc ${open ? "is-open" : ""}`}>
      <button className="sp-acc-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="sp-acc-title">{title}</span>
        <ChevronRight size={15} strokeWidth={2} className="sp-acc-chev" />
      </button>
      {open && <div className="sp-acc-body">{children}</div>}
    </div>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
  fontPreview = false,
}: {
  value: T;
  options: readonly { id: T; name: string }[];
  onChange: (v: T) => void;
  fontPreview?: boolean;
}) {
  return (
    <div className={`sp-seg ${fontPreview ? "is-fonts" : ""}`}>
      {options.map((o) => (
        <button
          key={o.id}
          className={`sp-seg-btn ${value === o.id ? "is-active" : ""}`}
          data-font={fontPreview ? o.id : undefined}
          onClick={() => onChange(o.id)}
        >
          {o.name}
        </button>
      ))}
    </div>
  );
}

function Switch({ label, hint, on, onChange }: { label: string; hint?: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="sp-row">
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <button role="switch" aria-checked={on} aria-label={label} className={`sp-switch ${on ? "is-on" : ""}`} onClick={() => onChange(!on)} />
    </div>
  );
}

function DefaultAppRow() {
  const [isDefault, setIsDefault] = useState<boolean | null>(null);
  const toast = useUi((s) => s.toast);
  const t = useT();
  const refresh = () => invoke<boolean>("is_default_markdown_app").then(setIsDefault).catch(() => setIsDefault(false));
  useEffect(() => void refresh(), []);

  const make = async () => {
    try {
      await invoke("make_default_markdown_app");
      toast(t("toast.defaultApp"));
      refresh();
    } catch (err) {
      toast(String(err));
    }
  };

  return (
    <div className="sp-row">
      <span>
        {t("settings.defaultApp")}
        <small>{isDefault ? t("settings.defaultAppIs") : t("settings.defaultAppNot")}</small>
      </span>
      {isDefault ? (
        <span className="sp-badge">{t("settings.default")}</span>
      ) : (
        <button className="sp-btn" onClick={make} disabled={isDefault === null}>
          {t("settings.makeDefault")}
        </button>
      )}
    </div>
  );
}

export function SettingsPanel() {
  const s = useSettings();
  const t = useT();
  const themes = useThemes();
  const named = <T extends string>(ids: readonly { id: T; name: string }[], prefix: string) =>
    ids.map((o) => ({ id: o.id, name: o.id === "system" || prefix !== "font" ? t(`${prefix}.${o.id}` as Key) : o.name }));

  return (
    <div className="sp">
      <div className="sp-tiles">
        {VIEW_TILES.map(({ mode, icon: Icon }) => (
          <button
            key={mode}
            className={`sp-tile ${s.mode === mode ? "is-active" : ""}`}
            onClick={() => s.setMode(mode)}
          >
            <Icon size={17} strokeWidth={1.75} />
            <span>{t(`mode.${mode}` as Key)}</span>
          </button>
        ))}
      </div>

      <Section title={t("settings.appearance")} defaultOpen>
        <div className="sp-label">{t("settings.theme")}</div>
        <div className="sp-themes">
          {themes.map((th) => {
            const active = s.theme === th.id;
            const { name } = th;
            return (
              <button
                key={th.id}
                className={`sp-theme ${active ? "is-active" : ""}`}
                aria-pressed={active}
                onClick={() => s.setTheme(th.id)}
                title={name}
              >
                <ThemeWindow colors={th.colors} night={th.night} />
                <span className="sp-theme-name">{name}</span>
              </button>
            );
          })}
        </div>
        {s.theme === "custom" && <CustomThemeEditor />}

        <div className="sp-label">{t("settings.font")}</div>
        <Segmented value={s.font} options={named(FONTS, "font")} onChange={s.setFont} fontPreview />

        <div className="sp-label">{t("settings.contentWidth")}</div>
        <Segmented value={s.width} options={named(WIDTHS, "width")} onChange={s.setWidth} />
      </Section>

      <Section title={t("settings.splitView")}>
        <div className="sp-label">{t("settings.layout")}</div>
        <div className="sp-tiles sp-tiles-2">
          <button
            className={`sp-tile sp-tile-row ${s.splitDir === "horizontal" ? "is-active" : ""}`}
            onClick={() => s.setSplitDir("horizontal")}
          >
            <Columns2 size={15} strokeWidth={1.75} /> {t("settings.sideBySide")}
          </button>
          <button
            className={`sp-tile sp-tile-row ${s.splitDir === "vertical" ? "is-active" : ""}`}
            onClick={() => s.setSplitDir("vertical")}
          >
            <Rows2 size={15} strokeWidth={1.75} /> {t("settings.topBottom")}
          </button>
        </div>
        <div className="sp-label">{t("settings.previewPadding")}</div>
        <Segmented
          value={s.previewPad}
          options={PREVIEW_PADS.map((p) => ({ id: p, name: t(`pad.${p}` as Key) }))}
          onChange={s.setPreviewPad}
        />
      </Section>

      <Section title={t("settings.general")}>
        <div className="sp-label">{t("settings.language")}</div>
        <select
          className="sp-select"
          value={s.language}
          onChange={(e) => s.setLanguage(e.target.value as typeof s.language)}
          aria-label={t("settings.language")}
        >
          {LANGUAGES.map((l) => (
            <option key={l.id} value={l.id}>
              {l.id === "system" ? t("language.system") : l.name}
            </option>
          ))}
        </select>
        <Switch
          label={t("settings.autosave")}
          hint={t("settings.autosaveHint")}
          on={s.autosave}
          onChange={s.setAutosave}
        />
        <Switch
          label={t("settings.wrapCode")}
          hint={t("settings.wrapCodeHint")}
          on={s.wrapCode}
          onChange={s.setWrapCode}
        />
        <Switch label={t("settings.statusBar")} on={s.showStatusBar} onChange={s.setShowStatusBar} />
        <Switch label={t("settings.alwaysOnTop")} on={s.alwaysOnTop} onChange={s.setAlwaysOnTop} />
        <DefaultAppRow />
      </Section>
    </div>
  );
}
