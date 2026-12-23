/** @file 多屏排布画布共用的前置窗口状态提示与兜底切换条，便于选中被重叠遮挡的底层窗口。 */
import { Button } from "@zaiji/ui";

/** 前置切换条中的单个窗口条目。 */
export interface MonitorTilePickerItem {
  /** 窗口稳定标识。 */
  readonly id: string;
  /** 窗口显示标题。 */
  readonly label: string;
}

/** MonitorTilePicker 组件属性。 */
export interface MonitorTilePickerProps {
  /** 参与当前排布画布的窗口列表。 */
  readonly items: readonly MonitorTilePickerItem[];
  /** 当前置顶高亮的窗口标识。 */
  readonly activeId?: string | null;
  /** 是否展示兜底切换按钮条（例如放大编辑或抽屉视图中）。 */
  readonly showButtons?: boolean;
  /** 选中并前置目标窗口回调。 */
  readonly onSelect?: (id: string) => void;
}

/** 渲染当前前置窗口状态提示及可选兜底前置切换按钮条。
 * @param props 窗口列表、当前前置标识、按钮条开关与选中回调。
 * @returns 状态提示与可选快捷切换组；无前置窗口且不显示按钮条时返回 null。
 */
export function MonitorTilePicker({
  items,
  activeId,
  showButtons = false,
  onSelect,
}: MonitorTilePickerProps) {
  const activeItem = activeId
    ? items.find((item) => item.id === activeId)
    : undefined;
  const renderButtons = Boolean(showButtons && items.length > 1 && onSelect);
  if (!activeItem && !renderButtons) return null;

  return (
    <div className="z-monitor-picker-wrap">
      {activeItem && (
        <p className="z-monitor-active-status" role="status">
          当前前置：<strong>{activeItem.label}</strong>
        </p>
      )}
      {renderButtons && onSelect && (
        <div
          className="z-monitor-picker"
          role="group"
          aria-label="选择前置窗口"
        >
          {items.map((item) => {
            const active = item.id === activeId;
            return (
              <Button
                key={item.id}
                size="sm"
                variant={active ? "primary" : "secondary"}
                aria-pressed={active}
                onClick={() => onSelect(item.id)}
              >
                {item.label}
              </Button>
            );
          })}
        </div>
      )}
    </div>
  );
}
