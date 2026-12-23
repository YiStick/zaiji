/** @file 周期排期甘特日历条视图 GanttCalendar（适配养成规划与活动时间轴）。 */
import type { ReactNode } from "react";
import { ScrollTableBox } from "../layout/ScrollTableBox.tsx";

/** 甘特日历单条任务跨度项。 */
export interface GanttTaskSpan {
  readonly id: string;
  readonly title: ReactNode;
  /** 起始列索引（0 起始，包含）。 */
  readonly startSlot: number;
  /** 结束列索引（0 起始，包含）。 */
  readonly endSlot: number;
  /** 1..8 图表定性色序号，默认 1。 */
  readonly colorIndex?: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
}

/** GanttCalendar 组件属性。 */
export interface GanttCalendarProps {
  /** 顶部时间刻度列名列表（如周一至周日或日期序列）。 */
  readonly slotLabels: readonly string[];
  /** 当前高亮列索引（如今日所在列）。 */
  readonly highlightSlot?: number;
  /** 排期任务列表。 */
  readonly tasks: readonly GanttTaskSpan[];
}

/** 渲染支持横向滚动的周期甘特时间轴。 */
export function GanttCalendar({
  slotLabels,
  highlightSlot,
  tasks,
}: GanttCalendarProps) {
  const count = Math.max(1, slotLabels.length);

  return (
    <ScrollTableBox ariaLabel="排期甘特日历">
      <div style={{ minWidth: Math.max(520, count * 76), padding: 12 }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: `148px repeat(${count}, minmax(0, 1fr))`,
            gap: 6,
            paddingBottom: 8,
            borderBottom: "1px solid var(--z-border-subtle)",
            fontSize: "var(--z-type-meta)",
            fontWeight: 600,
            color: "var(--z-text-2)",
          }}
        >
          <span>事项名称</span>
          {slotLabels.map((lbl, idx) => (
            <span
              key={`${lbl}-${idx}`}
              style={{
                textAlign: "center",
                color:
                  idx === highlightSlot
                    ? "var(--z-brand-primary)"
                    : "var(--z-text-2)",
              }}
            >
              {lbl}
            </span>
          ))}
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 8,
            paddingTop: 10,
          }}
        >
          {tasks.map((task) => {
            const start = Math.max(0, Math.min(count - 1, task.startSlot));
            const end = Math.max(start, Math.min(count - 1, task.endSlot));
            const colorVar = `var(--z-chart-${task.colorIndex ?? 1})`;
            return (
              <div
                key={task.id}
                style={{
                  display: "grid",
                  gridTemplateColumns: `148px repeat(${count}, minmax(0, 1fr))`,
                  gap: 6,
                  alignItems: "center",
                  fontSize: "var(--z-type-control)",
                }}
              >
                <span
                  style={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {task.title}
                </span>
                <div
                  style={{
                    gridColumn: `${start + 2} / ${end + 3}`,
                    height: 22,
                    borderRadius: 6,
                    background: colorVar,
                    opacity: 0.88,
                  }}
                />
              </div>
            );
          })}
        </div>
      </div>
    </ScrollTableBox>
  );
}
