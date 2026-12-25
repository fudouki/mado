import { useState, type ReactNode } from "react";
import { ChevronDown, FileText, X } from "lucide-react";
import { isDirty, useDocs } from "../app/store/docs";
import { useSettings } from "../app/store/settings";
import type { Heading } from "../render/markdown";
import { closeDocSafely } from "../lib/files";
import { useT } from "../i18n";

function Section({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <section className="sb-section">
      <button className="sb-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="sb-title">
          <ChevronDown size={10} strokeWidth={2.75} className={`sb-chev ${open ? "" : "is-closed"}`} />
          {title}
        </span>
        <span className="sb-count">{count}</span>
      </button>
      {open && <div className="sb-body">{children}</div>}
    </section>
  );
}

interface Props {
  headings: Heading[];
  activeHeading: string | null;
}

export function Sidebar({ headings, activeHeading }: Props) {
  const { docs, activeId, setActive } = useDocs();
  const { sidebarWidth, setSidebarWidth } = useSettings();
  const t = useT();
  const minDepth = Math.min(...headings.map((h) => h.depth), 6);

  const startResize = (e: React.PointerEvent) => {
    const startX = e.clientX;
    const startW = sidebarWidth;
    const onMove = (ev: PointerEvent) => setSidebarWidth(startW + ev.clientX - startX);
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      document.body.classList.remove("is-resizing");
    };
    document.body.classList.add("is-resizing");
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp, { once: true });
  };

  return (
    <aside className="sidebar" style={{ width: sidebarWidth }}>
      <div className="sidebar-scroll">
        {docs.length > 1 && (
          <Section title={t("sidebar.openFiles")} count={docs.length}>
            {docs.map((d) => (
              <div
                key={d.id}
                className={`of-item ${d.id === activeId ? "is-active" : ""}`}
                onClick={() => setActive(d.id)}
              >
                <FileText size={14} strokeWidth={1.75} className="of-icon" />
                <span className="of-name">{d.name}</span>
                {isDirty(d) && <span className="of-dot" />}
                <button
                  className="of-close"
                  title={t("sidebar.close", { name: d.name })}
                  onClick={(e) => {
                    e.stopPropagation();
                    closeDocSafely(d);
                  }}
                >
                  <X size={12} strokeWidth={2.25} />
                </button>
              </div>
            ))}
          </Section>
        )}

        <Section title={t("sidebar.outline")} count={headings.length}>
          {headings.length === 0 && <div className="sb-empty">{t("sidebar.noHeadings")}</div>}
          {headings.map((h, i) => (
            <button
              key={`${h.id}-${i}`}
              className={`outline-link outline-h${h.depth - minDepth + 1} ${h.id === activeHeading ? "is-active" : ""}`}
              style={{ paddingLeft: 8 + (h.depth - minDepth) * 12 }}
              title={h.text}
              onClick={() => document.getElementById(h.id)?.scrollIntoView({ behavior: "smooth" })}
            >
              {h.text}
            </button>
          ))}
        </Section>
      </div>
      <div
        className="sidebar-resize"
        title={t("sidebar.resize")}
        onPointerDown={startResize}
        onDoubleClick={() => setSidebarWidth(240)}
      />
    </aside>
  );
}
