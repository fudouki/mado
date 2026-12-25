import { invoke } from "@tauri-apps/api/core";
import { message, open, save } from "@tauri-apps/plugin-dialog";
import { isDirty, useDocs, type Doc } from "../app/store/docs";
import { useSettings } from "../app/store/settings";
import { useUi } from "../app/store/ui";
import { translate } from "../i18n";
import { prepareRenderer, setTask } from "../render/markdown";
import { linkTo } from "./links";
import { titleOf, unwrapMarkdown } from "./clip";

const basename = (p: string) => p.split(/[\\/]/).pop() ?? p;
const clock = () => new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export const MARKDOWN_EXTENSIONS = ["md", "markdown", "txt"];

export const isMarkdownPath = (p: string) =>
  MARKDOWN_EXTENSIONS.includes(p.split(".").pop()?.toLowerCase() ?? "");

export async function openPaths(paths: string[]) {
  for (const path of paths.filter(isMarkdownPath)) {
    try {
      const content = await invoke<string>("read_text_file", { path });
      await prepareRenderer(content);
      useDocs.getState().openDoc(path, content);
      useSettings.getState().pushRecent(path);
      useUi.getState().setStatus(translate("status.opened", { name: basename(path) }));
    } catch (err) {
      useUi.getState().setStatus(translate("status.openFailed", { error: String(err) }));
      useUi.getState().toast(translate("toast.openFailed", { name: basename(path) }));
    }
  }
}

export async function openWithDialog() {
  const picked = await open({
    multiple: true,
    filters: [{ name: "Markdown", extensions: MARKDOWN_EXTENSIONS }],
  });
  if (picked) await openPaths(Array.isArray(picked) ? picked : [picked]);
}

export async function newFromClipboard() {
  const text = unwrapMarkdown((await invoke<string | null>("read_clipboard").catch(() => null)) ?? "");
  if (!text.trim()) return useUi.getState().toast(translate("toast.clipboardEmpty"));
  await prepareRenderer(text);
  useDocs.getState().addDraft(titleOf(text) ?? translate("clipboard.untitled"), text);
  const { mode, setMode } = useSettings.getState();
  if (mode !== "split") setMode("preview");
}

export async function drainPendingOpens() {
  await openPaths(await invoke<string[]>("take_pending_opens"));
}

export const dirname = (p: string) => p.replace(/[\\/][^\\/]*$/, "");

const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp", "svg", "avif", "heic", "bmp"];

export async function pickImage(docPath: string | null): Promise<string | null> {
  const path = await open({ multiple: false, filters: [{ name: translate("format.image"), extensions: IMAGE_EXTENSIONS }] });
  if (typeof path !== "string") return null;
  return linkTo(docPath && dirname(docPath), path);
}

export async function syncFromDisk(path: string) {
  const disk = await invoke<string>("read_text_file", { path }).catch(() => null);
  const doc = useDocs.getState().docs.find((d) => d.path === path);
  if (disk === null || !doc || disk === doc.savedContent || writing.has(doc.id)) return;
  if (isDirty(doc) && doc.content !== disk) {
    useUi.getState().setStatus(translate("status.changedOnDisk", { name: doc.name }));
    return;
  }
  useDocs.getState().reloadDoc(doc.id, disk);
  useUi.getState().setStatus(translate("status.reloaded", { time: clock(), name: doc.name }));
}

const writing = new Set<string>();

async function writeDoc(doc: Doc, path: string) {
  writing.add(doc.id);
  try {
    await invoke("write_text_file", { path, contents: doc.content, expected: doc.savedContent });
    useDocs.getState().markSaved(doc.id, path, doc.content);
  } finally {
    writing.delete(doc.id);
  }
}

export function toggleTask(id: string, rendered: string, offset: number, index: number, done: boolean): boolean {
  const doc = useDocs.getState().docs.find((d) => d.id === id);
  const next = doc && setTask(doc.content, rendered, offset, index, done);
  if (!doc || next == null) return false;
  const wasClean = !isDirty(doc);
  useDocs.getState().updateContent(id, next);
  if (doc.path && wasClean && !writing.has(id)) void flushTasks(id, doc.path);
  else if (writing.has(id)) ticked.add(id);
  return true;
}

const ticked = new Set<string>();

async function flushTasks(id: string, path: string) {
  try {
    do {
      ticked.delete(id);
      const doc = useDocs.getState().docs.find((d) => d.id === id);
      if (!doc) return;
      await writeDoc(doc, path);
    } while (ticked.has(id));
  } catch (err) {
    if (err === "conflict") {
      const disk = await invoke<string>("read_text_file", { path }).catch(() => null);
      if (disk !== null) useDocs.getState().reloadDoc(id, disk);
      useUi.getState().toast(translate("toast.taskConflict"));
    } else {
      useUi.getState().toast(translate("toast.saveFailed", { error: String(err) }));
    }
  } finally {
    ticked.delete(id);
  }
}

async function resolveConflict(doc: Doc, path: string): Promise<boolean> {
  const labels = { yes: translate("conflict.overwrite"), no: translate("conflict.reload"), cancel: translate("unsaved.cancel") };
  const choice = await message(translate("conflict.message", { name: doc.name }), {
    title: translate("conflict.title"),
    kind: "warning",
    buttons: labels,
  });
  if (choice === labels.yes || choice === "Yes") return true;
  if (choice === labels.no || choice === "No") {
    useDocs.getState().reloadDoc(doc.id, await invoke<string>("read_text_file", { path }));
  }
  return false;
}

export async function saveDoc(doc: Doc, { forceDialog = false, quiet = false } = {}): Promise<boolean> {
  let path = forceDialog ? null : doc.path;
  if (!path) {
    path = await save({
      defaultPath: doc.path ?? `${doc.name}.md`,
      filters: [{ name: "Markdown", extensions: ["md", "markdown"] }],
    });
    if (!path) return false;
  }
  try {
    if (path !== doc.path) throw "missing";
    await writeDoc(doc, path);
  } catch (err) {
    if (err === "conflict") {
      if (quiet) useUi.getState().setStatus(translate("status.changedOnDisk", { name: doc.name }));
      if (quiet || !(await resolveConflict(doc, path))) return false;
    } else if (err !== "missing") {
      throw err;
    }
    await invoke("write_text_file", { path, contents: doc.content });
    useDocs.getState().markSaved(doc.id, path, doc.content);
  }
  useSettings.getState().pushRecent(path);
  useUi.getState().setStatus(translate("status.saved", { time: clock(), name: basename(path) }));
  return true;
}

export async function resolveUnsaved(docs: Doc[]): Promise<boolean> {
  for (const doc of docs.filter(isDirty)) {
    const labels = { yes: translate("unsaved.save"), no: translate("unsaved.dontSave"), cancel: translate("unsaved.cancel") };
    const choice = await message(translate("unsaved.message", { name: doc.name }), {
      title: translate("unsaved.title"),
      kind: "warning",
      buttons: labels,
    });
    if (choice === labels.yes || choice === "Yes") {
      const latest = useDocs.getState().docs.find((d) => d.id === doc.id) ?? doc;
      if (!(await saveDoc(latest))) return false;
    } else if (choice !== labels.no && choice !== "No") {
      return false;
    }
  }
  return true;
}

export async function closeDocSafely(doc: Doc) {
  if (await resolveUnsaved([doc])) useDocs.getState().closeDoc(doc.id);
}
