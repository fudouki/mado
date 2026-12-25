import { create } from "zustand";

export interface Doc {
  id: string;
  path: string | null;
  name: string;
  content: string;
  savedContent: string;
  rev: number;
}

interface DocsState {
  docs: Doc[];
  activeId: string | null;
  openDoc: (path: string, content: string) => void;
  newDoc: () => void;
  addDraft: (name: string, content: string) => void;
  closeDoc: (id: string) => void;
  setActive: (id: string) => void;
  updateContent: (id: string, content: string) => void;
  markSaved: (id: string, path: string, content: string) => void;
  reloadDoc: (id: string, content: string) => void;
}

const basename = (p: string) => p.split(/[\\/]/).pop() ?? p;

export const useDocs = create<DocsState>()((set, get) => ({
  docs: [],
  activeId: null,
  openDoc: (path, content) => {
    const existing = get().docs.find((d) => d.path === path);
    if (existing) {
      set({ activeId: existing.id });
      return;
    }
    const doc: Doc = { id: crypto.randomUUID(), path, name: basename(path), content, savedContent: content, rev: 0 };
    set((s) => ({ docs: [...s.docs, doc], activeId: doc.id }));
  },
  newDoc: () => {
    const doc: Doc = { id: crypto.randomUUID(), path: null, name: "Untitled", content: "", savedContent: "", rev: 0 };
    set((s) => ({ docs: [...s.docs, doc], activeId: doc.id }));
  },
  addDraft: (name, content) => {
    const doc: Doc = { id: crypto.randomUUID(), path: null, name, content, savedContent: "", rev: 0 };
    set((s) => ({ docs: [...s.docs, doc], activeId: doc.id }));
  },
  closeDoc: (id) =>
    set((s) => {
      const idx = s.docs.findIndex((d) => d.id === id);
      const docs = s.docs.filter((d) => d.id !== id);
      const activeId =
        s.activeId === id ? (docs[Math.min(idx, docs.length - 1)]?.id ?? null) : s.activeId;
      return { docs, activeId };
    }),
  setActive: (id) => set({ activeId: id }),
  updateContent: (id, content) =>
    set((s) => ({ docs: s.docs.map((d) => (d.id === id ? { ...d, content } : d)) })),
  markSaved: (id, path, content) =>
    set((s) => ({
      docs: s.docs.map((d) =>
        d.id === id ? { ...d, path, name: basename(path), savedContent: content } : d,
      ),
    })),
  reloadDoc: (id, content) =>
    set((s) => ({
      docs: s.docs.map((d) => (d.id === id ? { ...d, content, savedContent: content, rev: d.rev + 1 } : d)),
    })),
}));

export const isDirty = (d: Doc) => d.content !== d.savedContent;

export const useActiveDoc = () =>
  useDocs((s) => s.docs.find((d) => d.id === s.activeId) ?? null);
