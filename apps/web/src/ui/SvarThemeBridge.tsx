import { WillowDark } from "@svar-ui/react-core";
import "@svar-ui/react-core/style.css";
import type { CSSProperties, ReactNode } from "react";
import { REALM_PALETTE } from "./theme";

export interface SvarThemeBridgeProps {
  children: ReactNode;
  style?: CSSProperties;
  "data-testid"?: string;
}

export function SvarThemeBridge({
  children,
  style,
  "data-testid": testId,
}: SvarThemeBridgeProps) {
  return (
    <div
      data-testid={testId}
      className="realm-svar-bridge"
      style={{
        width: "100%",
        minHeight: 360,
        backgroundColor: REALM_PALETTE.bgElevated,
        border: `1px solid ${REALM_PALETTE.border}`,
        borderRadius: 8,
        overflow: "hidden",
        ...style,
      }}
    >
      <WillowDark fonts={false}>{children}</WillowDark>
    </div>
  );
}
