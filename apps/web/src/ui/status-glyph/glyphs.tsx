import type { ReactNode } from "react";

export type GlyphName =
  | "none"
  | "dot"
  | "pie-25"
  | "pie-50"
  | "pie-75"
  | "pause"
  | "exclamation"
  | "eye"
  | "check"
  | "x"
  | "minus";

export function renderInnerGlyph(
  glyph: GlyphName,
  fillOrStroke: string,
): ReactNode {
  switch (glyph) {
    case "none":
      return null;
    case "dot":
      return <circle cx="8" cy="8" r="2.5" fill={fillOrStroke} />;
    case "pie-25":
      return (
        <path d="M8 8 L8 3.5 A4.5 4.5 0 0 1 12.5 8 Z" fill={fillOrStroke} />
      );
    case "pie-50":
      return <path d="M8 3.5 A4.5 4.5 0 0 1 8 12.5 Z" fill={fillOrStroke} />;
    case "pie-75":
      return (
        <path d="M8 8 L8 3.5 A4.5 4.5 0 1 1 3.5 8 Z" fill={fillOrStroke} />
      );
    case "pause":
      return (
        <>
          <rect
            x="5.75"
            y="5"
            width="1.6"
            height="6"
            rx="0.6"
            fill={fillOrStroke}
          />
          <rect
            x="8.65"
            y="5"
            width="1.6"
            height="6"
            rx="0.6"
            fill={fillOrStroke}
          />
        </>
      );
    case "exclamation":
      return (
        <>
          <rect
            x="7.2"
            y="4.2"
            width="1.6"
            height="4.6"
            rx="0.7"
            fill={fillOrStroke}
          />
          <circle cx="8" cy="11" r="0.95" fill={fillOrStroke} />
        </>
      );
    case "eye":
      return (
        <>
          <path
            d="M3.6 8 C4.9 5.9 6.35 5.1 8 5.1 C9.65 5.1 11.1 5.9 12.4 8 C11.1 10.1 9.65 10.9 8 10.9 C6.35 10.9 4.9 10.1 3.6 8 Z"
            fill="none"
            stroke={fillOrStroke}
            strokeWidth="1.25"
            strokeLinejoin="round"
          />
          <circle cx="8" cy="8" r="1.45" fill={fillOrStroke} />
        </>
      );
    case "check":
      return (
        <path
          d="M4.8 8.2 L7.0 10.4 L11.4 5.6"
          fill="none"
          stroke={fillOrStroke}
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    case "x":
      return (
        <path
          d="M5.4 5.4 L10.6 10.6 M10.6 5.4 L5.4 10.6"
          fill="none"
          stroke={fillOrStroke}
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      );
    case "minus":
      return (
        <path
          d="M5 8 L11 8"
          fill="none"
          stroke={fillOrStroke}
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      );
  }
}
