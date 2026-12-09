import { ArrowCounterClockwise, Copy } from "@phosphor-icons/react";
import { Button, Input, Modal, message, Tabs } from "antd";
import { useCallback, useState } from "react";
import {
  ACTION_TONES,
  type ActionColorToken,
  type ActionTone,
  applyColorTokensToDocument,
  type CustomColorOverrides,
  DEFAULT_ACTION_COLORS,
  DEFAULT_STATUS_COLORS,
  loadCustomColorOverrides,
  resetCustomColorOverrides,
  type StatusColorToken,
  saveCustomColorOverrides,
  WS_HUMAN_TASK_STATUSES,
  type WsHumanTaskStatus,
} from "./colorTokens";
import { StatusGlyph } from "./status-glyph/StatusGlyph";

export interface ColorCustomizerModalProps {
  open: boolean;
  onClose: () => void;
}

export function ColorCustomizerModal({
  open,
  onClose,
}: ColorCustomizerModalProps) {
  const [overrides, setOverrides] = useState<CustomColorOverrides>(() =>
    loadCustomColorOverrides(),
  );

  const handleStatusColorChange = useCallback(
    (status: WsHumanTaskStatus, field: keyof StatusColorToken, val: string) => {
      setOverrides((prev) => {
        const next: CustomColorOverrides = {
          ...prev,
          statuses: {
            ...prev.statuses,
            [status]: {
              ...DEFAULT_STATUS_COLORS[status],
              ...prev.statuses?.[status],
              [field]: val,
            },
          },
        };
        saveCustomColorOverrides(next);
        applyColorTokensToDocument(next);
        return next;
      });
    },
    [],
  );

  const handleActionColorChange = useCallback(
    (tone: ActionTone, field: keyof ActionColorToken, val: string) => {
      setOverrides((prev) => {
        const next: CustomColorOverrides = {
          ...prev,
          actions: {
            ...prev.actions,
            [tone]: {
              ...DEFAULT_ACTION_COLORS[tone],
              ...prev.actions?.[tone],
              [field]: val,
            },
          },
        };
        saveCustomColorOverrides(next);
        applyColorTokensToDocument(next);
        return next;
      });
    },
    [],
  );

  const handleReset = useCallback(() => {
    resetCustomColorOverrides();
    const empty: CustomColorOverrides = {};
    setOverrides(empty);
    applyColorTokensToDocument(empty);
    message.success("Colors reset to defaults");
  }, []);

  const handleCopyJson = useCallback(() => {
    const jsonStr = JSON.stringify(overrides, null, 2);
    if (navigator?.clipboard) {
      navigator.clipboard
        .writeText(jsonStr)
        .then(() => message.success("Palette JSON copied to clipboard"))
        .catch(() => message.error("Failed to copy JSON to clipboard"));
    } else {
      message.error("Clipboard API not available");
    }
  }, [overrides]);

  const renderStatusRows = () => (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 12,
        maxHeight: "55vh",
        overflowY: "auto",
        paddingRight: 6,
      }}
    >
      {WS_HUMAN_TASK_STATUSES.map((status) => {
        const def = DEFAULT_STATUS_COLORS[status];
        const user = overrides.statuses?.[status];
        const iconVal = user?.icon ?? def.icon;
        const bgVal = user?.pillBg ?? def.pillBg;
        const fgVal = user?.pillFg ?? def.pillFg;

        return (
          <div
            key={status}
            style={{
              display: "grid",
              gridTemplateColumns: "140px 140px 1fr",
              alignItems: "center",
              gap: 12,
              padding: "6px 10px",
              background: "rgba(255, 255, 255, 0.03)",
              borderRadius: 6,
              border: "1px solid rgba(255, 255, 255, 0.06)",
            }}
          >
            {/* Status Label & Glyph */}
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                fontWeight: 500,
                color: "var(--text-1)",
              }}
            >
              <StatusGlyph status={status} size={16} />
              <span style={{ fontSize: 13 }}>{status}</span>
            </div>

            {/* Live Preview Badge */}
            <div>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "2px 8px",
                  borderRadius: 4,
                  fontSize: 12,
                  fontWeight: 500,
                  backgroundColor: bgVal,
                  color: fgVal,
                }}
              >
                <StatusGlyph status={status} size={14} />
                {status}
              </span>
            </div>

            {/* Inputs: Icon, Pill Bg, Pill Fg */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                justifyContent: "flex-end",
              }}
            >
              {/* Icon color */}
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 11,
                  color: "var(--text-3)",
                }}
              >
                <span>Icon:</span>
                <input
                  type="color"
                  value={iconVal.startsWith("#") ? iconVal : "#888888"}
                  onChange={(e) =>
                    handleStatusColorChange(status, "icon", e.target.value)
                  }
                  style={{
                    width: 22,
                    height: 22,
                    padding: 0,
                    border: "none",
                    borderRadius: 3,
                    cursor: "pointer",
                    background: "transparent",
                  }}
                />
                <Input
                  size="small"
                  value={iconVal}
                  onChange={(e) =>
                    handleStatusColorChange(status, "icon", e.target.value)
                  }
                  style={{ width: 68, fontSize: 11, padding: "1px 4px" }}
                />
              </label>

              {/* Pill Bg */}
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 11,
                  color: "var(--text-3)",
                }}
              >
                <span>Bg:</span>
                <input
                  type="color"
                  value={bgVal.startsWith("#") ? bgVal : "#444444"}
                  onChange={(e) =>
                    handleStatusColorChange(status, "pillBg", e.target.value)
                  }
                  style={{
                    width: 22,
                    height: 22,
                    padding: 0,
                    border: "none",
                    borderRadius: 3,
                    cursor: "pointer",
                    background: "transparent",
                  }}
                />
                <Input
                  size="small"
                  value={bgVal}
                  onChange={(e) =>
                    handleStatusColorChange(status, "pillBg", e.target.value)
                  }
                  style={{ width: 68, fontSize: 11, padding: "1px 4px" }}
                />
              </label>

              {/* Pill Fg */}
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 11,
                  color: "var(--text-3)",
                }}
              >
                <span>Fg:</span>
                <input
                  type="color"
                  value={fgVal.startsWith("#") ? fgVal : "#ffffff"}
                  onChange={(e) =>
                    handleStatusColorChange(status, "pillFg", e.target.value)
                  }
                  style={{
                    width: 22,
                    height: 22,
                    padding: 0,
                    border: "none",
                    borderRadius: 3,
                    cursor: "pointer",
                    background: "transparent",
                  }}
                />
                <Input
                  size="small"
                  value={fgVal}
                  onChange={(e) =>
                    handleStatusColorChange(status, "pillFg", e.target.value)
                  }
                  style={{ width: 68, fontSize: 11, padding: "1px 4px" }}
                />
              </label>
            </div>
          </div>
        );
      })}
    </div>
  );

  const renderActionRows = () => (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 12,
        maxHeight: "55vh",
        overflowY: "auto",
        paddingRight: 6,
      }}
    >
      {ACTION_TONES.map((tone) => {
        const def = DEFAULT_ACTION_COLORS[tone];
        const user = overrides.actions?.[tone];
        const bgVal = user?.bg ?? def.bg;
        const fgVal = user?.fg ?? def.fg;
        const borderVal = user?.border ?? def.border;
        const hoverBgVal = user?.hoverBg ?? def.hoverBg;

        return (
          <div
            key={tone}
            style={{
              display: "grid",
              gridTemplateColumns: "110px 130px 1fr",
              alignItems: "center",
              gap: 12,
              padding: "6px 10px",
              background: "rgba(255, 255, 255, 0.03)",
              borderRadius: 6,
              border: "1px solid rgba(255, 255, 255, 0.06)",
            }}
          >
            {/* Tone Label */}
            <div
              style={{
                fontWeight: 500,
                color: "var(--text-1)",
                fontSize: 13,
                textTransform: "capitalize",
              }}
            >
              {tone}
            </div>

            {/* Live Preview Button */}
            <div>
              <button
                type="button"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "3px 10px",
                  borderRadius: 4,
                  fontSize: 12,
                  fontWeight: 500,
                  backgroundColor: bgVal,
                  color: fgVal,
                  border: borderVal,
                  cursor: "pointer",
                }}
              >
                Action
              </button>
            </div>

            {/* Inputs: Bg, Fg, HoverBg, Border */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                justifyContent: "flex-end",
                flexWrap: "wrap",
              }}
            >
              {/* Bg */}
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 11,
                  color: "var(--text-3)",
                }}
              >
                <span>Bg:</span>
                <input
                  type="color"
                  value={bgVal.startsWith("#") ? bgVal : "#444444"}
                  onChange={(e) =>
                    handleActionColorChange(tone, "bg", e.target.value)
                  }
                  style={{
                    width: 22,
                    height: 22,
                    padding: 0,
                    border: "none",
                    borderRadius: 3,
                    cursor: "pointer",
                    background: "transparent",
                  }}
                />
                <Input
                  size="small"
                  value={bgVal}
                  onChange={(e) =>
                    handleActionColorChange(tone, "bg", e.target.value)
                  }
                  style={{ width: 68, fontSize: 11, padding: "1px 4px" }}
                />
              </label>

              {/* Fg */}
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 11,
                  color: "var(--text-3)",
                }}
              >
                <span>Fg:</span>
                <input
                  type="color"
                  value={fgVal.startsWith("#") ? fgVal : "#ffffff"}
                  onChange={(e) =>
                    handleActionColorChange(tone, "fg", e.target.value)
                  }
                  style={{
                    width: 22,
                    height: 22,
                    padding: 0,
                    border: "none",
                    borderRadius: 3,
                    cursor: "pointer",
                    background: "transparent",
                  }}
                />
                <Input
                  size="small"
                  value={fgVal}
                  onChange={(e) =>
                    handleActionColorChange(tone, "fg", e.target.value)
                  }
                  style={{ width: 68, fontSize: 11, padding: "1px 4px" }}
                />
              </label>

              {/* Hover Bg */}
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 11,
                  color: "var(--text-3)",
                }}
              >
                <span>Hover:</span>
                <input
                  type="color"
                  value={hoverBgVal.startsWith("#") ? hoverBgVal : "#555555"}
                  onChange={(e) =>
                    handleActionColorChange(tone, "hoverBg", e.target.value)
                  }
                  style={{
                    width: 22,
                    height: 22,
                    padding: 0,
                    border: "none",
                    borderRadius: 3,
                    cursor: "pointer",
                    background: "transparent",
                  }}
                />
                <Input
                  size="small"
                  value={hoverBgVal}
                  onChange={(e) =>
                    handleActionColorChange(tone, "hoverBg", e.target.value)
                  }
                  style={{ width: 68, fontSize: 11, padding: "1px 4px" }}
                />
              </label>

              {/* Border */}
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 11,
                  color: "var(--text-3)",
                }}
              >
                <span>Border:</span>
                <Input
                  size="small"
                  aria-label={`${tone} border`}
                  value={borderVal}
                  onChange={(e) =>
                    handleActionColorChange(tone, "border", e.target.value)
                  }
                  style={{ width: 140, fontSize: 11, padding: "1px 4px" }}
                />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <Modal
      open={open}
      onCancel={onClose}
      title="Customize Status & Action Colors"
      width={780}
      footer={
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", gap: 8 }}>
            <Button
              icon={<ArrowCounterClockwise size={14} />}
              onClick={handleReset}
            >
              Reset Defaults
            </Button>
            <Button icon={<Copy size={14} />} onClick={handleCopyJson}>
              Copy JSON
            </Button>
          </div>
          <Button type="primary" onClick={onClose}>
            Done
          </Button>
        </div>
      }
      styles={{
        body: { padding: "12px 0 0 0" },
      }}
    >
      <Tabs
        defaultActiveKey="statuses"
        items={[
          {
            key: "statuses",
            label: "Status Colors",
            children: renderStatusRows(),
          },
          {
            key: "actions",
            label: "Action Colors",
            children: renderActionRows(),
          },
        ]}
      />
    </Modal>
  );
}
