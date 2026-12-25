import { useEffect, useState } from "react";
import { useSettings } from "../app/store/settings";
import { useThemes } from "../app/themes";
import { PALETTES, THEME_COLORS, readHex, type PaletteId } from "../lib/themes";
import { useT } from "../i18n";

function ColorRow({ label, value, onChange }: { label: string; value: string; onChange: (hex: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <label className="sp-custom-row">
      <span>{label}</span>
      <input
        className="sp-field sp-hex"
        value={draft}
        spellCheck={false}
        aria-label={`${label} (hex)`}
        onChange={(e) => {
          setDraft(e.target.value);
          const hex = readHex(e.target.value);
          if (hex && e.target.value.trim().replace("#", "").length === 6) onChange(hex);
        }}
        onBlur={() => {
          const hex = readHex(draft);
          if (hex) onChange(hex);
          setDraft(hex ?? value);
        }}
      />
      <input className="sp-color" type="color" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function CustomThemeEditor() {
  const custom = useSettings((s) => s.custom);
  const setCustom = useSettings((s) => s.setCustom);
  const themes = useThemes();
  const [open, setOpen] = useState(false);
  const t = useT();

  const restart = (from: PaletteId) => setCustom({ from, colors: { ...PALETTES[from] } });
  return (
    <>
      <button className="sp-btn is-wide" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {t(open ? "custom.done" : "custom.edit")}
      </button>
      {open && (
        <div className="sp-custom">
          {THEME_COLORS.map((color) => (
            <ColorRow
              key={color}
              label={t(`custom.${color}`)}
              value={custom.colors[color]}
              onChange={(hex) => setCustom({ ...custom, colors: { ...custom.colors, [color]: hex } })}
            />
          ))}
          <select
            className="sp-select"
            value=""
            aria-label={t("custom.restart")}
            onChange={(e) => restart(e.target.value as PaletteId)}
          >
            <option value="" disabled>{t("custom.restart")}</option>
            {themes.filter((th) => th.id in PALETTES).map((th) => (
              <option key={th.id} value={th.id}>{th.name}</option>
            ))}
          </select>
        </div>
      )}
    </>
  );
}
