import {
  type ColumnConfig,
  Kanban,
  type KanbanCard,
  type KanbanInstanceApi,
  WillowDark as KanbanWillowDark,
} from "@svar-ui/react-kanban";
import "@svar-ui/react-kanban/style.css";
import { useCallback, useMemo } from "react";
import { SvarThemeBridge } from "./SvarThemeBridge";

export interface KanbanColumnDef {
  id: string;
  label: string;
}

export interface KanbanCardItem {
  id: string;
  label: string;
  column: string;
  description?: string;
  priority?: number;
}

export interface KanbanViewProps {
  columns: readonly KanbanColumnDef[];
  cards: readonly KanbanCardItem[];
  onMoveCard?: (cardId: string, toColumn: string) => void;
  onSelectCard?: (cardId: string) => void;
}

export function KanbanView({
  columns,
  cards,
  onMoveCard,
  onSelectCard,
}: KanbanViewProps) {
  const svarColumns = useMemo<ColumnConfig[]>(
    () =>
      columns.map((c) => ({
        id: c.id,
        label: c.label,
        addCard: false,
        menu: false,
      })),
    [columns],
  );

  const svarCards = useMemo<KanbanCard[]>(
    () =>
      cards.map((c) => ({
        id: c.id,
        label: c.label,
        column: c.column,
        description: c.description ?? "",
        priority: c.priority ?? 2,
      })),
    [cards],
  );

  const handleInit = useCallback(
    (api: KanbanInstanceApi) => {
      api.on("move-card", (ev) => {
        if (onMoveCard && ev?.id != null && ev.column != null) {
          onMoveCard(String(ev.id), String(ev.column));
        }
      });

      api.on("select-card", (ev) => {
        if (onSelectCard && ev?.id != null) {
          onSelectCard(String(ev.id));
        }
      });
    },
    [onMoveCard, onSelectCard],
  );

  return (
    <SvarThemeBridge data-testid="svar-kanban-view">
      <KanbanWillowDark fonts={false}>
        <div style={{ width: "100%", minHeight: 500, overflowX: "auto" }}>
          <Kanban
            columns={svarColumns}
            cards={svarCards}
            columnAccessor="column"
            card={{ description: true, priority: true }}
            init={handleInit}
          />
        </div>
      </KanbanWillowDark>
    </SvarThemeBridge>
  );
}
