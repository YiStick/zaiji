/** @file 工作台样板日常修习清单（含 FLIP 指针拖拽 + 浮空归位）、8 域增量同步与快捷跳转卡片组。 */
import { useState } from "react";
import {
  GameNavIcon,
  ScopedSyncControl,
  type SyncScopeId,
} from "@zaiji/game-assets";
import {
  Badge,
  Card,
  Checkbox,
  DragHandle,
  ProgressBar,
  ResponsiveGrid,
  SortableOverlay,
  SplitPane,
  usePointerSortable,
} from "@zaiji/ui";

interface DemoTask {
  readonly id: string;
  readonly label: string;
}

const INITIAL_DAILY_TASKS: readonly DemoTask[] = [
  { id: "d1", label: "逢魔之时 4 次探索与首领集结（17:00–22:00）" },
  { id: "d2", label: "结界卡太鼓 26h 收菜与三合一变异续挂" },
  { id: "d3", label: "地鬼每日三王声望打卡与契灵探查" },
  { id: "d4", label: "寮三十任务与阴界之门 70 层速刷" },
];

const QUICK_NAV_CARDS = [
  ["soul-calculator", "御魂计算", "Web Worker 毫秒级满暴一速求解"],
  ["soul-discard", "御魂整理", "可视化条件流筛选待奉纳胚子"],
  ["multi-launch", "多开窗口", "真实屏幕比例宫格排布与静音控制"],
  ["desktop-pet", "3D 桌崽", "不知火典藏与幼年晴明骨骼实模陪伴"],
] as const;

export interface PlaygroundWorkbenchTasksGridProps {
  readonly onNotify: (msg: string) => void;
}

/** 渲染工作台下方可拖拽分栏清单、同步控制器与快捷入口卡片。 */
export function PlaygroundWorkbenchTasksGrid({
  onNotify,
}: PlaygroundWorkbenchTasksGridProps) {
  const [tasks, setTasks] = useState<readonly DemoTask[]>(INITIAL_DAILY_TASKS);
  const [doneIds, setDoneIds] = useState<Set<string>>(
    () => new Set(["d1", "d2"]),
  );
  const [scopes, setScopes] = useState<readonly SyncScopeId[]>([
    "profile",
    "resources",
    "souls",
    "activity",
  ]);
  const sortable = usePointerSortable({
    items: tasks.map((t) => t.id),
    onReorder: (srcId, tgtId) => {
      setTasks((prev) => {
        const from = prev.findIndex((t) => t.id === srcId);
        const to = prev.findIndex((t) => t.id === tgtId);
        if (from < 0 || to < 0 || from === to) return prev;
        const copy = [...prev];
        const [picked] = copy.splice(from, 1);
        if (picked) copy.splice(to, 0, picked);
        return copy;
      });
    },
  });
  const pct = Math.round((doneIds.size / tasks.length) * 100);

  return (
    <>
      <SplitPane
        preset="56-44"
        primary={
          <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <strong>今日日常与周常修习清单（支持拖拽排序）</strong>
              <Badge tone={pct === 100 ? "success" : "brand"}>
                {doneIds.size} / {tasks.length} 已完成
              </Badge>
            </div>
            <ProgressBar
              value={doneIds.size}
              max={tasks.length}
              tone={pct === 100 ? "success" : "brand"}
              ariaLabel="今日修习进度"
            />
            {tasks.map((t) => {
              const itemProps = sortable.getItemProps(t.id);
              const isDragging = sortable.draggingId === t.id;
              return (
                <div
                  key={t.id}
                  {...itemProps}
                  className="z-sortable-item"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "6px 8px",
                    borderRadius: "var(--z-radius-recessed)",
                    ...(isDragging
                      ? {}
                      : {
                          background: "var(--z-bg-recessed)",
                          border: "1px solid var(--z-border-subtle)",
                        }),
                    ...itemProps.style,
                  }}
                >
                  <DragHandle {...sortable.getHandleProps(t.id)} />
                  <Checkbox
                    checked={doneIds.has(t.id)}
                    onChange={(ck) =>
                      setDoneIds((prev) => {
                        const next = new Set(prev);
                        if (ck) next.add(t.id);
                        else next.delete(t.id);
                        return next;
                      })
                    }
                    label={t.label}
                  />
                </div>
              );
            })}
            <SortableOverlay activeDrag={sortable.activeDrag}>
              {(id) => {
                const task = tasks.find((item) => item.id === id);
                if (!task) return null;
                return (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      height: "100%",
                      padding: "6px 8px",
                      borderRadius: "var(--z-radius-recessed)",
                      background: "var(--z-bg-elevated)",
                      border: "1px solid var(--z-brand-primary)",
                      color: "var(--z-text-1)",
                    }}
                  >
                    <DragHandle />
                    <span>{task.label}</span>
                  </div>
                );
              }}
            </SortableOverlay>
          </Card>
        }
        secondary={
          <ScopedSyncControl
            selectedScopes={scopes}
            lastUpdatedText="2 分钟前"
            onToggleScope={(sc) =>
              setScopes((prev) =>
                prev.includes(sc)
                  ? prev.filter((x) => x !== sc)
                  : [...prev, sc],
              )
            }
            onTriggerSync={(list) =>
              onNotify(`工作台触发 ${list.length} 域增量读取`)
            }
          />
        }
      />

      <ResponsiveGrid preset="cards">
        {QUICK_NAV_CARDS.map(([icon, title, desc]) => (
          <Card
            key={icon}
            interactive
            onClick={() => onNotify(`快捷跳转：${title}`)}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <GameNavIcon name={icon} size="lg" preferAsset />
              <div>
                <div style={{ fontWeight: 700 }}>{title}</div>
                <div style={{ fontSize: 11, color: "var(--z-text-2)" }}>
                  {desc}
                </div>
              </div>
            </div>
          </Card>
        ))}
      </ResponsiveGrid>
    </>
  );
}
