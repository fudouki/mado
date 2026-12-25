import {
  Bold, Code, Heading1, Heading2, Heading3, ImagePlus, Italic, Link, List, ListChecks, ListOrdered, Minus, SquareCode,
  Strikethrough, Table, TextQuote, type LucideIcon,
} from "lucide-react";
import { pickImage } from "../lib/files";
import { shortcut } from "../lib/platform";
import { useT } from "../i18n";
import { LinkPicker } from "./LinkPicker";
import { Popover } from "./Popover";

const GROUPS = [
  [["h1", Heading1, "⌥⌘1"], ["h2", Heading2, "⌥⌘2"], ["h3", Heading3, "⌥⌘3"]],
  [["bold", Bold, "⌘B"], ["italic", Italic, "⌘I"], ["strike", Strikethrough], ["code", Code, "⌘E"], ["link", Link]],
  [["bullet", List], ["ordered", ListOrdered], ["task", ListChecks]],
  [["quote", TextQuote], ["codeBlock", SquareCode], ["table", Table], ["image", ImagePlus], ["rule", Minus]],
] as const satisfies readonly (readonly (readonly [string, LucideIcon, string?])[])[];

export type ToolId = (typeof GROUPS)[number][number][0];

export type Active = ReadonlySet<string>;
export const NOTHING: Active = new Set();
export const sameTools = (a: Active, b: Active) => a.size === b.size && [...a].every((id) => b.has(id));

interface Props {
  active: Active;
  docPath: string | null;
  onTool: (id: ToolId, on: boolean, value: string, label: string) => void;
}

export function FormatBar({ active, docPath, onTool }: Props) {
  const t = useT();
  const use = async (id: ToolId) => {
    const value = id === "image" ? await pickImage(docPath) : "";
    if (value !== null) onTool(id, active.has(id), value, "");
  };
  return (
    <div className="format-bar" role="toolbar" aria-label={t("format.bar")}>
      {GROUPS.map((tools, i) => (
        <div className="format-group" key={i}>
          {tools.map(([id, Icon, keys]: readonly [ToolId, LucideIcon, string?]) => {
            const label = t(`format.${id}`);
            const picks = id === "link" && !active.has(id);
            const button = (open = false) => (
              <button
                key={id}
                type="button"
                className={`format-btn ${open || active.has(id) ? "is-on" : ""}`}
                title={keys ? `${label} (${shortcut(keys)})` : label}
                aria-label={label}
                aria-pressed={active.has(id)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={picks ? undefined : () => void use(id)}
              >
                <Icon size={16} strokeWidth={1.75} />
              </button>
            );
            if (!picks) return button();
            return (
              <Popover key={id} trigger={button} className="pop-links">
                {(close) => (
                  <LinkPicker
                    docPath={docPath}
                    onPick={(href, name) => {
                      close();
                      onTool(id, false, href, name);
                    }}
                  />
                )}
              </Popover>
            );
          })}
        </div>
      ))}
    </div>
  );
}
