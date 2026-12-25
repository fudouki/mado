import { HighlightStyle } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";

export const highlight = HighlightStyle.define([
  { tag: t.heading, color: "var(--md-heading)" },
  { tag: t.heading1, fontWeight: "800", fontSize: "1.25em" },
  { tag: t.heading2, fontWeight: "750", fontSize: "1.12em" },
  { tag: [t.heading3, t.heading4, t.heading5, t.heading6], fontWeight: "700" },
  { tag: t.strong, fontWeight: "700" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.strikethrough, textDecoration: "line-through" },
  { tag: [t.link, t.url], color: "var(--md-link)" },
  { tag: t.quote, color: "var(--md-fg-muted)", fontStyle: "italic" },
  { tag: t.monospace, color: "var(--md-syntax-string)" },
  { tag: [t.processingInstruction, t.meta, t.contentSeparator], color: "var(--md-fg-subtle)" },
  { tag: t.keyword, color: "var(--md-syntax-keyword)" },
  { tag: [t.string, t.special(t.string)], color: "var(--md-syntax-string)" },
  { tag: [t.number, t.bool, t.null], color: "var(--md-syntax-number)" },
  { tag: t.comment, color: "var(--md-syntax-comment)", fontStyle: "italic" },
  { tag: [t.function(t.variableName), t.typeName, t.className], color: "var(--md-syntax-title)" },
  { tag: [t.propertyName, t.attributeName], color: "var(--md-syntax-attr)" },
]);
