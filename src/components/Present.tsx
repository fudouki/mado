import { useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ALargeSmall, Maximize2, Minimize2, Palette, PanelBottomOpen, Rows3, X } from "lucide-react";
import { useSettings } from "../app/store/settings";
import { useThemes } from "../app/themes";
import { Popover } from "./Popover";
import { Preview, type PreviewProps } from "./Preview";
import { useT, type Key } from "../i18n";

interface Props {
  page: PreviewProps;
  startAt: string | null;
  onExit: () => void;
}

const SPACING = { normal: 1.7, wide: 1.9, relaxed: 2.15 } as const;
const IDLE_MS = 2200;

export function Present({ page, startAt, onExit }: Props) {
  const { presentSize, presentSpacing, setPresentSize, setPresentSpacing, theme, setTheme } = useSettings();
  const themes = useThemes();
  const t = useT();
  const [idle, setIdle] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const timer = useRef<number>(undefined);
  const dock = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (startAt) scroll.current?.querySelector(`[id="${CSS.escape(startAt)}"]`)?.scrollIntoView();
    scroll.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const wake = () => {
      setIdle(false);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        if (!dock.current?.matches(":hover") && !dock.current?.querySelector(".pop")) setIdle(true);
      }, IDLE_MS);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector(".present .pop")) onExit();
    };
    wake();
    window.addEventListener("mousemove", wake);
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener("mousemove", wake);
      window.removeEventListener("keydown", onKey);
    };
  }, [onExit]);

  useEffect(() => () => void getCurrentWindow().setFullscreen(false), []);

  const toggleFullscreen = async () => {
    await getCurrentWindow().setFullscreen(!fullscreen);
    setFullscreen(!fullscreen);
  };

  const style = {
    ["--present-size" as string]: `${presentSize}px`,
    ["--present-lh" as string]: SPACING[presentSpacing],
  };

  return (
    <div className="present" style={style}>
      <div className="present-scroll" ref={scroll} tabIndex={-1}>
        <div className="present-doc">
          <Preview {...page} />
        </div>
      </div>

      <div ref={dock} className={`present-dock ${idle ? "is-idle" : ""}`}>
        {hidden ? null : (
          <div className="present-bar">
            <Popover
              up
              align="right"
              className="present-pop"
              trigger={(open) => (
                <button className={`present-btn ${open ? "is-on" : ""}`} title={t("present.textSize")}>
                  <ALargeSmall size={17} strokeWidth={1.75} />
                </button>
              )}
            >
              {() => (
                <div className="present-pop-row">
                  <button className="present-step" title={t("present.smaller")} onClick={() => setPresentSize(presentSize - 2)}>−</button>
                  <span className="present-val">{presentSize}px</span>
                  <button className="present-step" title={t("present.larger")} onClick={() => setPresentSize(presentSize + 2)}>+</button>
                </div>
              )}
            </Popover>
            <Popover
              up
              align="right"
              className="present-pop"
              trigger={(open) => (
                <button className={`present-btn ${open ? "is-on" : ""}`} title={t("present.lineSpacing")}>
                  <Rows3 size={17} strokeWidth={1.75} />
                </button>
              )}
            >
              {(close) =>
                (["normal", "wide", "relaxed"] as const).map((sp) => (
                  <button
                    key={sp}
                    className={`present-item ${presentSpacing === sp ? "is-sel" : ""}`}
                    onClick={() => { setPresentSpacing(sp); close(); }}
                  >
                    {t(`present.spacing.${sp}` as Key)}
                  </button>
                ))
              }
            </Popover>
            <Popover
              up
              align="right"
              className="present-pop"
              trigger={(open) => (
                <button className={`present-btn ${open ? "is-on" : ""}`} title={t("present.theme")}>
                  <Palette size={17} strokeWidth={1.75} />
                </button>
              )}
            >
              {(close) =>
                themes.map((th) => (
                  <button
                    key={th.id}
                    className={`present-item ${theme === th.id ? "is-sel" : ""}`}
                    onClick={() => { setTheme(th.id); close(); }}
                  >
                    <span className="present-swatch" style={{ background: th.colors.bg }} />
                    {th.name}
                  </button>
                ))
              }
            </Popover>
            <span className="present-sep" />
            <button className="present-btn" title={fullscreen ? t("present.exitFullscreen") : t("present.fullscreen")} onClick={toggleFullscreen}>
              {fullscreen ? <Minimize2 size={16} strokeWidth={1.75} /> : <Maximize2 size={16} strokeWidth={1.75} />}
            </button>
            <button className="present-btn present-exit" title={t("present.exit")} onClick={onExit}>
              <X size={17} strokeWidth={1.75} />
            </button>
          </div>
        )}
        <button
          className="present-side"
          title={hidden ? t("present.showControls") : t("present.hideControls")}
          onClick={() => setHidden((h) => !h)}
        >
          <PanelBottomOpen size={17} strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
}
