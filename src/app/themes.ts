import { useMemo } from "react";
import { useT } from "../i18n";
import { PALETTES, type Palette } from "../lib/themes";
import { THEMES, useSettings, type ThemeId } from "./store/settings";

export interface ThemeChoice {
  id: ThemeId;
  name: string;
  colors: Palette;
  night?: Palette;
}

export function useThemes(): ThemeChoice[] {
  const custom = useSettings((s) => s.custom);
  const t = useT();
  return useMemo(
    () =>
      THEMES.map(({ id }) => {
        const name = t(`theme.${id}`);
        if (id === "system") return { id, name, colors: PALETTES.light, night: PALETTES.dark };
        return { id, name, colors: id === "custom" ? custom.colors : PALETTES[id] };
      }),
    [custom, t],
  );
}
