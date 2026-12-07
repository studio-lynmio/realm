import { type CSSProperties, useId } from "react";
import { type GlyphName, renderInnerGlyph } from "./glyphs";

export type RingStyle = "dashed" | "solid" | "filled";

export interface StatusGlyphProps {
  ring: RingStyle;
  glyph?: GlyphName;
  color?: string;
  size?: number;
  className?: string;
  style?: CSSProperties;
}

export function StatusGlyph({
  ring,
  glyph = "none",
  color = "currentColor",
  size = 14,
  className,
  style,
}: StatusGlyphProps) {
  const maskId = useId();

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={className}
      style={{ display: "inline-block", flexShrink: 0, ...style }}
    >
      {ring === "filled" ? (
        <>
          <defs>
            <mask id={maskId}>
              <rect width="16" height="16" fill="white" />
              {renderInnerGlyph(glyph, "black")}
            </mask>
          </defs>
          <circle
            cx="8"
            cy="8"
            r="6.5"
            fill={color}
            mask={glyph !== "none" ? `url(#${maskId})` : undefined}
          />
        </>
      ) : (
        <>
          <circle
            cx="8"
            cy="8"
            r="5.75"
            stroke={color}
            strokeWidth="1.5"
            strokeDasharray={ring === "dashed" ? "2.4 2.1" : undefined}
            strokeLinecap={ring === "dashed" ? "round" : undefined}
          />
          {renderInnerGlyph(glyph, color)}
        </>
      )}
    </svg>
  );
}
