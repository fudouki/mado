import rehypeHighlight from "rehype-highlight";
import rehypeKatex from "rehype-katex";
import { registerExtra, renderMarkdown } from "../src/render/markdown";

registerExtra("math", rehypeKatex);
registerExtra("code", rehypeHighlight);

(globalThis as unknown as { madoRender: (src: string) => string }).madoRender = (src: string) =>
  renderMarkdown(src, null, { mathml: true }).html;
