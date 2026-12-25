const HUES = ["#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#ef4444", "#06b6d4", "#ec4899", "#84cc16", "#f97316", "#6366f1", "#14b8a6", "#a855f7"];

const full = (hex: string) => (hex.length === 4 ? hex.replace(/[^#]/g, "$&$&") : hex);
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(full(hex).slice(i, i + 2), 16));

export function mix(a: string, b: string, share: number): string {
  const [x, y] = [rgb(a), rgb(b)];
  return `#${x.map((v, i) => Math.round(v * share + y[i] * (1 - share)).toString(16).padStart(2, "0")).join("")}`;
}

function look(root: HTMLElement) {
  const style = getComputedStyle(root);
  const token = (name: string) => style.getPropertyValue(`--md-${name}`).trim();
  const [bg, fg, muted, border, fill, accent] = ["bg", "fg", "fg-muted", "border-strong", "bg-elevated", "accent-dark"].map(token);
  const vars: Record<string, string | boolean> = {
    darkMode: style.colorScheme === "dark",
    background: bg,
    fontSize: "15px",
    primaryColor: fill,
    primaryTextColor: fg,
    primaryBorderColor: border,
    secondaryColor: mix(accent, bg, 0.14),
    secondaryTextColor: fg,
    secondaryBorderColor: border,
    tertiaryColor: mix(fill, bg, 0.5),
    tertiaryTextColor: fg,
    tertiaryBorderColor: border,
    lineColor: muted,
    textColor: fg,
    titleColor: fg,
    edgeLabelBackground: bg,
    noteBkgColor: mix("#f59e0b", bg, 0.14),
    noteTextColor: fg,
    noteBorderColor: mix("#f59e0b", bg, 0.45),
    actorLineColor: border,
    pieStrokeColor: bg,
    pieOuterStrokeColor: bg,
    pieStrokeWidth: "2px",
    pieOpacity: "1",
    pieSectionTextColor: fg,
    git0: accent,
    gitBranchLabel0: bg,
  };
  HUES.forEach((hue, i) => {
    vars[`cScale${i}`] = mix(hue, bg, 0.2);
    vars[`cScaleLabel${i}`] = fg;
    vars[`cScaleInv${i}`] = mix(hue, bg, 0.5);
    vars[`pie${i + 1}`] = mix(hue, bg, 0.55);
    if (i > 0 && i < 8) vars[`git${i}`] = mix(hue, fg, 0.8);
  });
  const probe = root.appendChild(document.createElement("span"));
  probe.style.fontFamily = "var(--md-font-body)";
  const fontFamily = getComputedStyle(probe).fontFamily;
  probe.remove();
  return { themeVariables: { ...vars, fontFamily }, fontFamily };
}

let seq = 0;

export async function renderMermaid(root: HTMLElement) {
  const blocks = root.querySelectorAll<HTMLElement>(".mermaid-block");
  if (blocks.length === 0) return;
  const { default: mermaid } = await import("mermaid");
  mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: "base", ...look(root) });
  for (const block of blocks) {
    const source = block.dataset.source ?? block.textContent ?? "";
    block.dataset.source = source;
    try {
      const { svg } = await mermaid.render(`mado-mermaid-${++seq}`, source);
      block.innerHTML = svg;
      block.classList.remove("mermaid-error");
    } catch (err) {
      block.classList.add("mermaid-error");
      block.textContent = source;
      block.title = err instanceof Error ? err.message : String(err);
    }
  }
}
