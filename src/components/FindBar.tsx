import { useEffect, useMemo, useRef, useState } from "react";
import { CaseSensitive, ChevronDown, ChevronUp, Regex, WholeWord, X } from "lucide-react";
import { useUi } from "../app/store/ui";
import { useT } from "../i18n";

interface Props {
  root: HTMLElement | null;
  version: string;
}

function buildMatcher(query: string, caseSensitive: boolean, wholeWord: boolean, regex: boolean) {
  if (!query) return null;
  try {
    let src = regex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (wholeWord) src = `\\b${src}\\b`;
    return new RegExp(src, caseSensitive ? "g" : "gi");
  } catch {
    return "invalid" as const;
  }
}

function findRanges(root: HTMLElement, re: RegExp): Range[] {
  const ranges: Range[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) =>
      n.parentElement?.closest(".code-head, .katex-mathml, svg, style, script")
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  });
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.nodeValue ?? "";
    re.lastIndex = 0;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      if (m[0].length === 0) {
        re.lastIndex++;
        continue;
      }
      const r = document.createRange();
      r.setStart(node, m.index);
      r.setEnd(node, m.index + m[0].length);
      ranges.push(r);
    }
  }
  return ranges;
}

export function FindBar({ root, version }: Props) {
  const setFindOpen = useUi((s) => s.setFindOpen);
  const t = useT();
  const [query, setQuery] = useState("");
  const [caseSensitive, setCase] = useState(false);
  const [wholeWord, setWord] = useState(false);
  const [regex, setRegex] = useState(false);
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  const matcher = buildMatcher(query, caseSensitive, wholeWord, regex);
  const ranges = useMemo(
    () => (root && matcher instanceof RegExp ? findRanges(root, matcher) : []),
    [root, version, query, caseSensitive, wholeWord, regex],
  );
  const current = ranges.length ? ((index % ranges.length) + ranges.length) % ranges.length : -1;

  useEffect(() => setIndex(0), [query, caseSensitive, wholeWord, regex]);

  useEffect(() => {
    CSS.highlights.set("mado-hit", new Highlight(...ranges));
    if (current >= 0) {
      CSS.highlights.set("mado-hit-active", new Highlight(ranges[current]));
      ranges[current].startContainer.parentElement?.scrollIntoView({ block: "center", behavior: "smooth" });
    } else {
      CSS.highlights.delete("mado-hit-active");
    }
  }, [ranges, current]);

  useEffect(
    () => () => {
      CSS.highlights.delete("mado-hit");
      CSS.highlights.delete("mado-hit-active");
    },
    [],
  );

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") setFindOpen(false);
    if (e.key === "Enter") setIndex((i) => i + (e.shiftKey ? -1 : 1));
  };

  const toggle = (on: boolean, set: (v: boolean) => void, title: string, Icon: typeof Regex) => (
    <button className={`fb-opt ${on ? "is-on" : ""}`} title={title} aria-pressed={on} onClick={() => set(!on)}>
      <Icon size={15} strokeWidth={1.9} />
    </button>
  );

  return (
    <div className="find-bar" role="search" aria-label={t("find.dialog")}>
      <input
        ref={input}
        className={`fb-input ${matcher === "invalid" ? "is-invalid" : ""}`}
        placeholder={regex ? t("find.regexPlaceholder") : t("find.placeholder")}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={onKey}
        spellCheck={false}
      />
      <span className="fb-count">
        {matcher === "invalid" ? t("find.invalid") : query ? (ranges.length ? `${current + 1}/${ranges.length}` : t("find.noMatch")) : ""}
      </span>
      {toggle(caseSensitive, setCase, t("find.matchCase"), CaseSensitive)}
      {toggle(wholeWord, setWord, t("find.wholeWord"), WholeWord)}
      {toggle(regex, setRegex, t("find.regex"), Regex)}
      <span className="fb-sep" />
      <button className="fb-opt" title={t("find.prev")} disabled={!ranges.length} onClick={() => setIndex((i) => i - 1)}>
        <ChevronUp size={15} strokeWidth={1.9} />
      </button>
      <button className="fb-opt" title={t("find.next")} disabled={!ranges.length} onClick={() => setIndex((i) => i + 1)}>
        <ChevronDown size={15} strokeWidth={1.9} />
      </button>
      <button className="fb-opt" title={t("find.close")} onClick={() => setFindOpen(false)}>
        <X size={15} strokeWidth={1.9} />
      </button>
    </div>
  );
}
