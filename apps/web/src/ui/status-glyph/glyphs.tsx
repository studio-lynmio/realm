import type { ReactNode } from "react";

export type StatusInnerIconName =
  | "dot"
  | "pause"
  | "exclamation"
  | "eye"
  | "check"
  | "x"
  | "minus";

export function renderInnerIcon(
  name: StatusInnerIconName,
  color: string,
): ReactNode {
  switch (name) {
    case "dot":
      return <circle cx="10" cy="10" r="3" fill={color} />;
    case "pause":
      return (
        <>
          <rect
            x="7.3"
            y="6.4"
            width="1.9"
            height="7.2"
            rx="0.7"
            fill={color}
          />
          <rect
            x="10.8"
            y="6.4"
            width="1.9"
            height="7.2"
            rx="0.7"
            fill={color}
          />
        </>
      );
    case "exclamation":
      return (
        <>
          <rect
            x="9.1"
            y="5.5"
            width="1.8"
            height="5.5"
            rx="0.8"
            fill={color}
          />
          <circle cx="10" cy="13.5" r="1.1" fill={color} />
        </>
      );
    case "eye":
      return (
        <>
          <path
            d="M4.8 10 C6.3 7.5 8.1 6.5 10 6.5 C11.9 6.5 13.7 7.5 15.2 10 C13.7 12.5 11.9 13.5 10 13.5 C8.1 13.5 6.3 12.5 4.8 10 Z"
            fill="none"
            stroke={color}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <circle cx="10" cy="10" r="1.75" fill={color} />
        </>
      );
    case "check":
      return (
        <path
          d="M6.2 10.3 L8.8 12.9 L13.8 7.3"
          fill="none"
          stroke={color}
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    case "x":
      return (
        <path
          d="M6.9 6.9 L13.1 13.1 M13.1 6.9 L6.9 13.1"
          fill="none"
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
        />
      );
    case "minus":
      return (
        <path
          d="M6.4 10 L13.6 10"
          fill="none"
          stroke={color}
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      );
  }
}
