import { create } from "zustand";
import { useDocs, type Doc } from "./store/docs";
import { openPaths } from "../lib/files";

interface Place {
  key: string;
  top: number;
}

const MAX_PLACES = 100;

export const useNav = create<{ back: Place[]; forward: Place[] }>()(() => ({ back: [], forward: [] }));

export const docKey = (d: Doc) => d.path ?? d.id;

export const positions = new Map<string, number>();

let page: { key: string; el: HTMLElement } | null = null;
export const setPage = (next: typeof page) => void (page = next);

let pending: { key: string; hash: string } | null = null;

let travelling = false;

const activeDoc = () => {
  const { docs, activeId } = useDocs.getState();
  return docs.find((d) => d.id === activeId);
};

function here(): Place | null {
  const doc = activeDoc();
  return doc ? { key: docKey(doc), top: positions.get(docKey(doc)) ?? 0 } : null;
}

const push = (list: Place[], place: Place) => [...list, place].slice(-MAX_PLACES);

function remember(place: Place) {
  useNav.setState((s) => ({ back: push(s.back, place), forward: [] }));
}

useDocs.subscribe((s, prev) => {
  if (travelling || s.activeId === prev.activeId) return;
  const left = s.docs.find((d) => d.id === prev.activeId);
  if (left) remember({ key: docKey(left), top: positions.get(docKey(left)) ?? 0 });
});

async function travel(from: "back" | "forward", to: "back" | "forward") {
  if (travelling) return;
  travelling = true;
  try {
    const origin = here();
    for (;;) {
      const places = useNav.getState()[from];
      const place = places[places.length - 1];
      if (!place) return;
      useNav.setState({ [from]: places.slice(0, -1) });
      const open = useDocs.getState().docs.find((d) => docKey(d) === place.key);
      if (!open && !place.key.startsWith("/")) continue;
      positions.set(place.key, place.top);
      if (open) useDocs.getState().setActive(open.id);
      else await openPaths([place.key]);
      const now = activeDoc();
      if (!now || docKey(now) !== place.key) continue;
      if (page?.key === place.key) page.el.scrollTop = place.top;
      if (origin) useNav.setState((s) => ({ [to]: push(s[to], origin) }));
      return;
    }
  } finally {
    travelling = false;
  }
}

export const goBack = () => travel("back", "forward");
export const goForward = () => travel("forward", "back");

function findPart(root: HTMLElement, hash: string): HTMLElement | null {
  const byId = root.querySelector<HTMLElement>(`[id="${CSS.escape(hash)}"]`);
  if (byId) return byId;
  const wanted = hash.trim().toLowerCase();
  return (
    Array.from(root.querySelectorAll<HTMLElement>(".prose :is(h1,h2,h3,h4,h5,h6)")).find(
      (h) => h.textContent?.trim().toLowerCase() === wanted,
    ) ?? null
  );
}

export function jumpTo(root: HTMLElement, hash: string) {
  const target = hash ? findPart(root, hash) : null;
  if (!target) return;
  const from = here();
  if (from) remember(from);
  target.scrollIntoView({ behavior: "smooth" });
}

export async function openAt(path: string, hash: string) {
  if (hash && page?.key === path) return jumpTo(page.el, hash);
  pending = hash ? { key: path, hash } : null;
  await openPaths([path]);
}

export function restorePosition(key: string, el: HTMLElement) {
  const target = pending?.key === key ? findPart(el, pending.hash) : null;
  if (pending?.key === key) pending = null;
  if (target) target.scrollIntoView();
  else el.scrollTop = positions.get(key) ?? 0;
}
