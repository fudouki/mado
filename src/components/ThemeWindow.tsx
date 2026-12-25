import { useId } from "react";
import type { Palette } from "../lib/themes";

function Landscape({ colors, eyes }: { colors: Palette; eyes: boolean }) {
  return (
    <>
      <rect width="96" height="60" fill={colors.bg} />
      <circle cx="66" cy="19" r="10" fill={colors.accent} />
      {eyes && (
        <g fill={colors.bg}>
          <circle cx="62.4" cy="19" r="2.1" />
          <circle cx="69.6" cy="19" r="2.1" />
        </g>
      )}
      <path d="M0 34Q20 20 44 33T96 29V60H0z" fill={colors.link} />
      <path d="M0 42Q30 48 54 38T96 38V60H0z" fill={colors.heading} />
      <path d="M0 47Q22 42 48 49T96 46V60H0z" fill={colors.code} />
      <path d="M0 54Q34 59 60 53T96 54V60H0z" fill={colors.fg} />
    </>
  );
}

export function ThemeWindow({ colors, night }: { colors: Palette; night?: Palette }) {
  const id = useId();
  return (
    <svg className="sp-window" viewBox="0 0 96 60" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <Landscape colors={colors} eyes={!night} />
      {night && (
        <>
          <clipPath id={id}>
            <path d="M48 0H0V60H48z" />
          </clipPath>
          <g clipPath={`url(#${id})`}>
            <Landscape colors={night} eyes={false} />
            <circle cx="28" cy="19" r="10" fill={night.fg} />
            <circle cx="32.5" cy="16" r="8.5" fill={night.bg} />
          </g>
        </>
      )}
    </svg>
  );
}
