import { Input, type InputRef, Tooltip } from "antd";
import { useEffect, useRef, useState } from "react";
import { IconSearch } from "../icons";

export interface TopBarSearchInputProps {
  globalFilter?: string | undefined;
  onGlobalFilterChange?: ((filter: string) => void) | undefined;
}

export function TopBarSearchInput({
  globalFilter,
  onGlobalFilterChange,
}: TopBarSearchInputProps) {
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const searchInputRef = useRef<InputRef>(null);

  useEffect(() => {
    const handleSearchShortcut = (e: KeyboardEvent) => {
      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const active = document.activeElement;
        if (
          active &&
          (active.tagName === "INPUT" ||
            active.tagName === "TEXTAREA" ||
            active.getAttribute("contenteditable") === "true")
        ) {
          return;
        }
        e.preventDefault();
        setIsSearchOpen(true);
        setTimeout(() => searchInputRef.current?.focus(), 0);
      }
    };
    window.addEventListener("keydown", handleSearchShortcut);
    return () => window.removeEventListener("keydown", handleSearchShortcut);
  }, []);

  if (isSearchOpen || globalFilter) {
    return (
      <Input
        ref={searchInputRef}
        size="small"
        placeholder="Search... (/ to focus, Esc to clear)"
        prefix={
          <span
            style={{
              color: "var(--text-4)",
              display: "inline-flex",
            }}
          >
            <IconSearch size={13} />
          </span>
        }
        value={globalFilter ?? ""}
        onChange={(e) => onGlobalFilterChange?.(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            onGlobalFilterChange?.("");
            setIsSearchOpen(false);
          }
        }}
        onBlur={() => {
          if (!globalFilter) {
            setIsSearchOpen(false);
          }
        }}
        allowClear
        style={{ width: 180, height: 28 }}
      />
    );
  }

  return (
    <Tooltip title="Search tasks (/ to focus)">
      <button
        type="button"
        aria-label="Search"
        className="realm-control-pill"
        style={{ padding: "0 8px" }}
        onClick={() => {
          setIsSearchOpen(true);
          setTimeout(() => searchInputRef.current?.focus(), 0);
        }}
      >
        <IconSearch size={14} />
      </button>
    </Tooltip>
  );
}
