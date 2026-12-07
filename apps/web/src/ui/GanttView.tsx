import {
  Gantt,
  type IApi,
  type IColumnConfig,
  type ILink,
  type IScaleConfig,
  type ITask,
} from "@svar-ui/react-gantt";
import "@svar-ui/react-gantt/style.css";
import { Typography } from "antd";
import { useCallback, useMemo, useRef } from "react";
import { SvarThemeBridge } from "./SvarThemeBridge";

export interface GanttItem {
  id: string;
  text: string;
  start: Date;
  end: Date;
  progress?: number;
  type?: "task" | "summary" | "milestone";
  status?: string;
}

export interface GanttLinkItem {
  id: string;
  source: string;
  target: string;
  type: "s2s" | "s2e" | "e2s" | "e2e";
}

export interface GanttViewProps {
  items: readonly GanttItem[];
  links?: readonly GanttLinkItem[];
  onSelectItem?: (id: string) => void;
  onRescheduleItem?: (id: string, start: Date, end: Date) => void;
}

const DEFAULT_SCALES: IScaleConfig[] = [
  { unit: "month", step: 1, format: "yyyy-MM" },
  { unit: "day", step: 1, format: "dd" },
];

const DEFAULT_COLUMNS: IColumnConfig[] = [
  { id: "text", header: "任务 / 资产", width: 220, flexgrow: 1 },
  { id: "start", header: "开始", width: 100, align: "center" },
  { id: "duration", header: "天数", width: 64, align: "center" },
];

export function GanttView({
  items,
  links = [],
  onSelectItem,
  onRescheduleItem,
}: GanttViewProps) {
  const onSelectItemRef = useRef(onSelectItem);
  onSelectItemRef.current = onSelectItem;

  const onRescheduleItemRef = useRef(onRescheduleItem);
  onRescheduleItemRef.current = onRescheduleItem;

  const tasks = useMemo<ITask[]>(
    () =>
      items.map((item) => ({
        id: item.id,
        text: item.text,
        start: item.start,
        end: item.end,
        progress: item.progress ?? 0,
        type: item.type ?? "task",
      })),
    [items],
  );

  const ganttLinks = useMemo<ILink[]>(
    () =>
      links.map((l) => ({
        id: l.id,
        source: l.source,
        target: l.target,
        type: l.type,
      })),
    [links],
  );

  const handleInit = useCallback((api: IApi) => {
    api.on("select-task", (ev) => {
      if (onSelectItemRef.current && ev?.id != null) {
        onSelectItemRef.current(String(ev.id));
      }
    });

    api.on("update-task", (ev) => {
      if (!onRescheduleItemRef.current || ev?.id == null || ev.inProgress) {
        return;
      }
      const updated = api.getTask(ev.id);
      const start = ev.task?.start ?? updated?.start;
      const end = ev.task?.end ?? updated?.end;
      if (start instanceof Date && end instanceof Date) {
        onRescheduleItemRef.current(String(ev.id), start, end);
      }
    });
  }, []);

  if (tasks.length === 0) {
    return (
      <SvarThemeBridge data-testid="svar-gantt-view">
        <div style={{ padding: 24, textAlign: "center" }}>
          <Typography.Text type="secondary">
            当前数据集没有包含起止时间（startAt / dueAt）的排期项。切换到 Task
            标签页可查看甘特排期。
          </Typography.Text>
        </div>
      </SvarThemeBridge>
    );
  }

  return (
    <SvarThemeBridge data-testid="svar-gantt-view">
      <div
        style={{
          width: "100%",
          height: "calc(100vh - 240px)",
          minHeight: 500,
        }}
      >
        <Gantt
          tasks={tasks}
          links={ganttLinks}
          scales={DEFAULT_SCALES}
          columns={DEFAULT_COLUMNS}
          cellHeight={36}
          init={handleInit}
        />
      </div>
    </SvarThemeBridge>
  );
}
