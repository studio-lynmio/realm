import {
  type ColumnConfig,
  Kanban,
  type KanbanCard,
  type KanbanInstanceApi,
} from "@svar-ui/react-kanban";
import "@svar-ui/react-kanban/style.css";
import { useCallback, useMemo, useRef } from "react";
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
  resetKey?: string | number;
  onMoveCard?: (cardId: string, toColumn: string) => void;
  onSelectCard?: (cardId: string) => void;
}

export function KanbanView({
  columns,
  cards,
  resetKey,
  onMoveCard,
  onSelectCard,
}: KanbanViewProps) {
  const onMoveCardRef = useRef(onMoveCard);
  onMoveCardRef.current = onMoveCard;

  const onSelectCardRef = useRef(onSelectCard);
  onSelectCardRef.current = onSelectCard;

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

  const handleInit = useCallback((api: KanbanInstanceApi) => {
    api.on("move-card", (ev) => {
      if (onMoveCardRef.current && ev?.id != null && ev.column != null) {
        onMoveCardRef.current(String(ev.id), String(ev.column));
      }
    });

    api.on("select-card", (ev) => {
      if (onSelectCardRef.current && ev?.id != null) {
        onSelectCardRef.current(String(ev.id));
      }
    });
  }, []);

  return (
    <SvarThemeBridge data-testid="svar-kanban-view">
      <div
        style={{
          width: "100%",
          height: "calc(100vh - 240px)",
          minHeight: 520,
          overflowX: "auto",
        }}
      >
        <Kanban
          key={resetKey}
          columns={svarColumns}
          cards={svarCards}
          columnAccessor="column"
          card={{ description: true, priority: true }}
          init={handleInit}
        />
      </div>
    </SvarThemeBridge>
  );
}
