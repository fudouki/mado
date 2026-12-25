import { useEffect, useState } from "react";
import { FileStack, FileText, Loader2, X } from "lucide-react";
import { PDF_MARGINS, useSettings, type PdfOptions } from "../app/store/settings";
import { useDocs } from "../app/store/docs";
import { useUi } from "../app/store/ui";
import { exportPdf } from "../export";
import { useT, type Key } from "../i18n";

const PAPERS: { id: PdfOptions["paper"]; name: string; size: string }[] = [
  { id: "a4", name: "A4", size: "210 × 297 mm" },
  { id: "letter", name: "Letter", size: "8.5 × 11 in" },
  { id: "legal", name: "Legal", size: "8.5 × 14 in" },
];

const basename = (p: string) => p.split(/[\\/]/).pop() ?? p;

export function PdfDialog() {
  const { pdf, setPdf } = useSettings();
  const { setPdfDialogOpen, toast, setStatus } = useUi();
  const [busy, setBusy] = useState(false);
  const t = useT();
  const close = () => !busy && setPdfDialogOpen(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const run = async () => {
    const { docs, activeId } = useDocs.getState();
    const doc = docs.find((d) => d.id === activeId);
    if (!doc) return;
    setBusy(true);
    setStatus(t("status.generatingPdf"));
    try {
      const path = await exportPdf(doc, pdf);
      if (path) {
        const done = t("toast.exported", { format: "PDF", name: basename(path) });
        toast(done);
        setStatus(done);
        setPdfDialogOpen(false);
      } else {
        setStatus("");
      }
    } catch (err) {
      const failed = t("toast.exportFailed", { format: "PDF", error: String(err) });
      toast(failed);
      setStatus(failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="dialog pdf-dialog" role="dialog" aria-label={t("pdf.title")}>
        <div className="dialog-head">
          <h2>{t("pdf.title")}</h2>
          <button className="dialog-x" onClick={close} title={t("pdf.close")} disabled={busy}>
            <X size={16} strokeWidth={2} />
          </button>
        </div>

        <div className="dialog-label">{t("pdf.paperSize")}</div>
        <div className="pdf-papers">
          {PAPERS.map((p) => (
            <button
              key={p.id}
              className={`pdf-opt ${pdf.paper === p.id ? "is-active" : ""}`}
              onClick={() => setPdf({ paper: p.id })}
            >
              <strong>{p.name}</strong>
              <span>{p.size}</span>
            </button>
          ))}
        </div>

        <div className="dialog-label">{t("pdf.orientation")}</div>
        <div className="sp-seg">
          <button className={`sp-seg-btn ${!pdf.landscape ? "is-active" : ""}`} onClick={() => setPdf({ landscape: false })}>
            {t("pdf.portrait")}
          </button>
          <button className={`sp-seg-btn ${pdf.landscape ? "is-active" : ""}`} onClick={() => setPdf({ landscape: true })}>
            {t("pdf.landscape")}
          </button>
        </div>

        <div className="dialog-label">{t("pdf.layout")}</div>
        <div className="pdf-layouts">
          <button
            className={`pdf-opt pdf-layout ${pdf.paginated ? "is-active" : ""}`}
            onClick={() => setPdf({ paginated: true })}
          >
            <FileStack size={20} strokeWidth={1.6} />
            <span>
              <strong>{t("pdf.paginated")}</strong>
              <span>{t("pdf.paginatedDesc")}</span>
            </span>
          </button>
          <button
            className={`pdf-opt pdf-layout ${!pdf.paginated ? "is-active" : ""}`}
            onClick={() => setPdf({ paginated: false })}
          >
            <FileText size={20} strokeWidth={1.6} />
            <span>
              <strong>{t("pdf.singlePage")}</strong>
              <span>{t("pdf.singlePageDesc")}</span>
            </span>
          </button>
        </div>

        <div className="dialog-label">{t("pdf.margins")}</div>
        <div className="sp-seg">
          {(Object.keys(PDF_MARGINS) as PdfOptions["margin"][]).map((m) => (
            <button
              key={m}
              className={`sp-seg-btn ${pdf.margin === m ? "is-active" : ""}`}
              onClick={() => setPdf({ margin: m })}
            >
              {t(`pdf.margin.${m}` as Key)} ({PDF_MARGINS[m]}″)
            </button>
          ))}
        </div>

        <div className="dialog-foot">
          {busy && (
            <span className="pdf-progress">
              <Loader2 size={14} strokeWidth={2} className="spin" />
              {t("pdf.rendering")}
            </span>
          )}
          <button className="btn-secondary" onClick={close} disabled={busy}>
            {t("pdf.cancel")}
          </button>
          <button className="btn-primary" onClick={run} disabled={busy}>
            {t("pdf.export")}
          </button>
        </div>
      </div>
    </div>
  );
}
