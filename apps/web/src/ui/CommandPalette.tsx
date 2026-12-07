import { MagnifyingGlass } from "@phosphor-icons/react";
import { Command } from "cmdk";
import { KIND_ICONS } from "./icons";
import { StatusGlyph } from "./status-glyph";

export interface CommandPaletteContextItem {
  id: string;
  label: string;
  path: string;
}

export interface CommandPaletteTaskItem {
  id: string;
  code: string;
  name: string;
  status: string;
}

export interface CommandPaletteQuickAction {
  id: string;
  label: string;
  shortcut?: string | undefined;
  onSelect: () => void;
}

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contexts: ReadonlyArray<CommandPaletteContextItem>;
  tasks: ReadonlyArray<CommandPaletteTaskItem>;
  quickActions: ReadonlyArray<CommandPaletteQuickAction>;
  onSelectContext: (contextId: string) => void;
  onSelectTask: (taskId: string) => void;
}

export function CommandPalette({
  open,
  onOpenChange,
  contexts,
  tasks,
  quickActions,
  onSelectContext,
  onSelectTask,
}: CommandPaletteProps) {
  if (!open) {
    return null;
  }

  const close = () => onOpenChange(false);

  return (
    <div className="realm-cmdk-backdrop">
      <button
        type="button"
        aria-label="Close command palette"
        tabIndex={-1}
        className="realm-cmdk-scrim"
        onClick={close}
      />
      <div
        className="realm-cmdk-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            close();
          }
        }}
      >
        <Command label="Command Palette" className="realm-cmdk">
          <div className="realm-cmdk-input-wrap">
            <MagnifyingGlass
              size={16}
              weight="bold"
              style={{ color: "var(--text-4)", flexShrink: 0 }}
            />
            <Command.Input
              autoFocus
              placeholder="Search tasks, contexts, or actions..."
              className="realm-cmdk-input"
            />
          </div>
          <Command.List className="realm-cmdk-list">
            <Command.Empty className="realm-cmdk-empty">
              No matching results
            </Command.Empty>

            {quickActions.length > 0 && (
              <Command.Group
                heading="Quick Actions"
                className="realm-cmdk-group"
              >
                {quickActions.map((action) => (
                  <Command.Item
                    key={action.id}
                    value={`action ${action.label}`}
                    className="realm-cmdk-item"
                    onSelect={() => {
                      action.onSelect();
                      close();
                    }}
                  >
                    <span className="realm-cmdk-item-label">
                      {action.label}
                    </span>
                    {action.shortcut && (
                      <kbd className="realm-cmdk-kbd">{action.shortcut}</kbd>
                    )}
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {contexts.length > 0 && (
              <Command.Group heading="Contexts" className="realm-cmdk-group">
                {contexts.map((ctx) => (
                  <Command.Item
                    key={ctx.id}
                    value={`context ${ctx.label} ${ctx.path}`}
                    className="realm-cmdk-item"
                    onSelect={() => {
                      onSelectContext(ctx.id);
                      close();
                    }}
                  >
                    <span className="realm-cmdk-item-icon">
                      <KIND_ICONS.context size={15} />
                    </span>
                    <span className="realm-cmdk-item-label">{ctx.label}</span>
                    {ctx.path && ctx.path !== ctx.label && (
                      <span className="realm-cmdk-item-meta">{ctx.path}</span>
                    )}
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {tasks.length > 0 && (
              <Command.Group heading="Tasks" className="realm-cmdk-group">
                {tasks.map((task) => (
                  <Command.Item
                    key={task.id}
                    value={`task ${task.code} ${task.name}`}
                    className="realm-cmdk-item"
                    onSelect={() => {
                      onSelectTask(task.id);
                      close();
                    }}
                  >
                    <span className="realm-cmdk-item-icon">
                      <StatusGlyph status={task.status} size={15} />
                    </span>
                    <span className="realm-cmdk-item-label">{task.name}</span>
                    <span className="realm-cmdk-item-code">{task.code}</span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}
          </Command.List>
          <div className="realm-cmdk-footer">
            <span>↑↓ Navigate</span>
            <span>↵ Select</span>
            <span>Esc Close</span>
          </div>
        </Command>
      </div>
    </div>
  );
}
