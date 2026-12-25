export const IS_MAC = /Macintosh|Mac OS X/.test(navigator.userAgent);

export function shortcut(label: string): string {
  if (IS_MAC) return label;
  return label.replace(/⌘/g, "Ctrl+").replace(/⇧/g, "Shift+").replace(/⌥/g, "Alt+");
}
