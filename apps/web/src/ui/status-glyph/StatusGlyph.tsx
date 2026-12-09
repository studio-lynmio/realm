import { type CSSProperties, type ReactNode, useId } from "react";
import { describePieSectorPath } from "./geometry";
import { renderInnerIcon, type StatusInnerIconName } from "./glyphs";
import { resolveStatusGlyph, type StatusGlyphMeta } from "./registry";

export type StatusRing = "dashed" | "solid" | "filled" | "none";
export type StatusComposeOp = "add" | "subtract";
export type StatusInner =
  | { kind: "none" }
  | { kind: "pie"; progress: number }
  | { kind: "icon"; name: StatusInnerIconName }
  | { kind: "custom"; element: ReactNode };

export interface StatusGlyphProps {
  status?: string;
  overrides?: Record<string, StatusGlyphMeta>;
  ring?: StatusRing;
  op?: StatusComposeOp;
  inner?: StatusInner;
  color?: string;
  size?: number;
  monochrome?: boolean;
  className?: string;
  style?: CSSProperties;
}

function renderRing(ring: StatusRing, strokeOrFill: string): ReactNode {
  switch (ring) {
    case "dashed":
      return (
        <circle
          cx="10"
          cy="10"
          r="7.2"
          stroke={strokeOrFill}
          strokeWidth="1.8"
          strokeDasharray="2.8 2.2"
          strokeLinecap="round"
        />
      );
    case "solid":
      return (
        <circle
          cx="10"
          cy="10"
          r="7.2"
          stroke={strokeOrFill}
          strokeWidth="1.8"
        />
      );
    case "filled":
      return <circle cx="10" cy="10" r="8" fill={strokeOrFill} />;
    case "none":
      return null;
  }
}

function renderInner(inner: StatusInner, color: string): ReactNode {
  switch (inner.kind) {
    case "none":
      return null;
    case "pie": {
      const d = describePieSectorPath(10, 10, 5.2, inner.progress);
      return d ? <path d={d} fill={color} /> : null;
    }
    case "icon":
      return renderInnerIcon(inner.name, color);
    case "custom":
      return inner.element;
  }
}

export function StatusGlyph({
  status,
  overrides,
  ring: ringProp,
  op: opProp,
  inner: innerProp,
  color: colorProp,
  size = 16,
  monochrome,
  className,
  style,
}: StatusGlyphProps) {
  const maskId = useId();
  const meta = status ? resolveStatusGlyph(status, overrides) : undefined;
  const ring = ringProp ?? meta?.ring ?? "solid";
  const op = opProp ?? meta?.op ?? "add";
  const inner = innerProp ?? meta?.inner ?? { kind: "none" };
  const baseColor =
    colorProp ??
    (status && meta?.color
      ? `var(--status-${status}-icon, ${meta.color})`
      : (meta?.color ?? "currentColor"));
  const color = monochrome
    ? "var(--text-4, rgba(255, 255, 255, 0.42))"
    : baseColor;

  const hasInner = inner.kind !== "none";

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className={className}
      style={{ display: "inline-block", flexShrink: 0, ...style }}
    >
      {op === "subtract" && hasInner ? (
        <>
          <defs>
            <mask id={maskId}>
              <rect width="20" height="20" fill="white" />
              {renderInner(inner, "black")}
            </mask>
          </defs>
          <g mask={`url(#${maskId})`}>{renderRing(ring, color)}</g>
        </>
      ) : (
        <>
          {renderRing(ring, color)}
          {renderInner(inner, color)}
        </>
      )}
    </svg>
  );
}
