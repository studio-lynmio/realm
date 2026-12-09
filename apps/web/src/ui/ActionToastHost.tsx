import {
  ArrowUUpLeft,
  CheckCircle,
  Info,
  Trash,
  X,
} from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";

export interface ActionToastButtonProps {
  key: string;
  label: string;
  shortcutHint?: string | undefined;
  primary?: boolean | undefined;
  onClick: () => void | Promise<void>;
}

export interface ActionToastProps {
  id: string;
  title: string;
  subtitle?: string | undefined;
  tone: "success" | "undo" | "delete" | "info";
  durationMs: number;
  actions: readonly ActionToastButtonProps[];
}

export interface ActionToastHostProps {
  toasts: readonly ActionToastProps[];
  onDismiss: (id: string) => void;
}

function SingleActionToast({
  toast,
  onDismiss,
}: {
  toast: ActionToastProps;
  onDismiss: (id: string) => void;
}) {
  const [isPaused, setIsPaused] = useState(false);
  const remainingMsRef = useRef(toast.durationMs);
  const lastStartRef = useRef(Date.now());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (isPaused) {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      remainingMsRef.current -= Date.now() - lastStartRef.current;
      return;
    }

    if (remainingMsRef.current <= 0) {
      onDismiss(toast.id);
      return;
    }

    lastStartRef.current = Date.now();
    timerRef.current = setTimeout(() => {
      onDismiss(toast.id);
    }, remainingMsRef.current);

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isPaused, onDismiss, toast.id]);

  const getToneIcon = () => {
    switch (toast.tone) {
      case "success":
        return <CheckCircle size={16} weight="fill" color="#10b981" />;
      case "undo":
        return <ArrowUUpLeft size={16} weight="bold" color="#f59e0b" />;
      case "delete":
        return <Trash size={16} weight="bold" color="#ef4444" />;
      default:
        return <Info size={16} weight="bold" color="#3b82f6" />;
    }
  };

  return (
    <div
      role="status"
      data-testid="action-toast-card"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      style={{
        pointerEvents: "auto",
        width: "100%",
        maxWidth: 380,
        backgroundColor: "#18181b",
        border: "1px solid rgba(255, 255, 255, 0.12)",
        borderRadius: 10,
        boxShadow: "0 12px 32px rgba(0, 0, 0, 0.55)",
        color: "#f4f4f5",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        transition: "transform 0.2s ease, opacity 0.2s ease",
      }}
    >
      <div
        style={{
          padding: "12px 14px",
          display: "flex",
          flexDirection: "column",
          gap: 6,
        }}
      >
        {/* Header row: Icon + Title + Close Button */}
        <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
          <div style={{ marginTop: 2, flexShrink: 0 }}>{getToneIcon()}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: "#fafafa",
                lineHeight: "18px",
                wordBreak: "break-word",
              }}
            >
              {toast.title}
            </div>
            {toast.subtitle && (
              <div
                style={{
                  fontSize: 12,
                  color: "#a1a1aa",
                  lineHeight: "16px",
                  marginTop: 2,
                  wordBreak: "break-word",
                }}
              >
                {toast.subtitle}
              </div>
            )}
          </div>
          <button
            type="button"
            aria-label="Close notification"
            onClick={() => onDismiss(toast.id)}
            style={{
              background: "transparent",
              border: "none",
              color: "#71717a",
              cursor: "pointer",
              padding: 2,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 4,
            }}
          >
            <X size={12} weight="bold" />
          </button>
        </div>

        {/* Action buttons row */}
        {toast.actions.length > 0 && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              marginTop: 4,
              flexWrap: "wrap",
            }}
          >
            {toast.actions.map((act) => {
              const isPrimary = act.primary;
              return (
                <button
                  key={act.key}
                  type="button"
                  onClick={() => {
                    void act.onClick();
                    onDismiss(toast.id);
                  }}
                  style={{
                    cursor: "pointer",
                    fontSize: 12,
                    fontWeight: 500,
                    padding: "4px 10px",
                    borderRadius: 6,
                    border: isPrimary
                      ? "1px solid #3b82f6"
                      : "1px solid rgba(255, 255, 255, 0.15)",
                    backgroundColor: isPrimary ? "#2563eb" : "#27272a",
                    color: isPrimary ? "#ffffff" : "#e4e4e7",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    transition: "all 0.15s ease",
                  }}
                >
                  <span>{act.label}</span>
                  {act.shortcutHint && (
                    <span
                      style={{
                        fontSize: 10,
                        backgroundColor: isPrimary
                          ? "rgba(255,255,255,0.25)"
                          : "rgba(255, 255, 255, 0.1)",
                        color: isPrimary ? "#ffffff" : "#a1a1aa",
                        padding: "1px 5px",
                        borderRadius: 3,
                        fontWeight: 600,
                        lineHeight: "12px",
                      }}
                    >
                      {act.shortcutHint}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Progress indicator */}
      <div
        style={{
          height: 2,
          backgroundColor:
            toast.tone === "delete"
              ? "#ef4444"
              : toast.tone === "undo"
                ? "#f59e0b"
                : "#3b82f6",
          opacity: 0.8,
        }}
      />
    </div>
  );
}

export function ActionToastHost({ toasts, onDismiss }: ActionToastHostProps) {
  if (toasts.length === 0) {
    return null;
  }

  return (
    <div
      data-testid="action-toast-host"
      style={{
        position: "absolute",
        left: 16,
        bottom: 16,
        zIndex: 60,
        pointerEvents: "none",
        display: "flex",
        flexDirection: "column-reverse",
        gap: 8,
        maxWidth: 380,
        width: "100%",
      }}
    >
      {toasts.slice(0, 3).map((t) => (
        <SingleActionToast key={t.id} toast={t} onDismiss={onDismiss} />
      ))}
    </div>
  );
}
