import type { Mode } from "../app/store/settings";

export function shortcutAction(e: KeyboardEvent, mode: Mode): string | null {
  const key = e.key.toLowerCase();
  const editing = mode === "source" || mode === "edit";

  if (e.shiftKey && !e.altKey) {
    if (key === "n") return "file:new-clipboard";
    if (key === "s") return "file:save-as";
    if (key === "p") return "file:export:pdf";
    return null;
  }
  if (e.altKey) return !e.shiftKey && key === "e" ? "file:export-again" : null;

  switch (key) {
    case "n": return "file:new";
    case "o": return "file:open";
    case "s": return "file:save";
    case "w": return "file:close-tab";
    case "q": return "app:quit";
    case "f": return editing ? null : "edit:find";
    case "[": return editing ? null : "view:back";
    case "]": return editing ? null : "view:forward";
    case "\\": return "view:toggle-sidebar";
    case "1": return "view:preview";
    case "2": return "view:edit";
    case "3": return "view:source";
    case "4": return "view:split";
    case "5": return "view:present";
    case "0": return "view:actual-size";
    case "=": case "+": return "view:zoom-in";
    case "-": return "view:zoom-out";
    default: return null;
  }
}
