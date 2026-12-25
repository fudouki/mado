import { create } from "zustand";

interface Toast {
  id: number;
  text: string;
}

interface UiState {
  cursor: { line: number; col: number } | null;
  findOpen: boolean;
  pdfDialogOpen: boolean;
  setPdfDialogOpen: (open: boolean) => void;
  toasts: Toast[];
  status: string;
  setStatus: (status: string) => void;
  setCursor: (cursor: UiState["cursor"]) => void;
  setFindOpen: (open: boolean) => void;
  toast: (text: string) => void;
}

let toastSeq = 0;

export const useUi = create<UiState>()((set) => ({
  cursor: null,
  findOpen: false,
  pdfDialogOpen: false,
  setPdfDialogOpen: (pdfDialogOpen) => set({ pdfDialogOpen }),
  toasts: [],
  status: "",
  setStatus: (status) => set({ status }),
  setCursor: (cursor) => set({ cursor }),
  setFindOpen: (findOpen) => set({ findOpen }),
  toast: (text) => {
    const id = ++toastSeq;
    set((s) => ({ toasts: [...s.toasts, { id, text }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 2600);
  },
}));
