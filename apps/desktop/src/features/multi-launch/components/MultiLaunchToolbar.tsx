/** @file 在游戏窗口卡片内展示跨页勾选状态与批量启动、前置、关闭操作。 */
import { Button, UiIcon } from '@zaiji/ui';
import { BringToFrontButton } from './BringToFrontButton';

/** MultiLaunchToolbar 的输入与交互契约，各字段保留业务说明。 */
interface MultiLaunchToolbarProps {
  /** 统计始终覆盖全部分页，筛选不会清除勾选。 */
  readonly total: number;
  readonly selected: number;
  readonly running: number;
  /** 已勾选且正在运行的窗口数量，用于驱动批量前置与关闭可用状态。 */
  readonly runningSelected: number;
  /** 当前队列标识及是否存在勾选的运行窗口。 */
  readonly busy: string;
  readonly canClose: boolean;
  /** 勾选且已确认停止的窗口数量；未知状态不作为可启动窗口。 */
  readonly startable: number;
  /** 全选或取消全部配置。 */
  readonly onSelect: (selected: boolean) => void;
  /** 复用已有批量启动、前置及关闭操作；队列取消位于启动进度弹框。 */
  readonly onStart: () => void;
  readonly onBringToFront: () => void;
  readonly onClose: () => void;
}

/** 将批量操作放在窗口列表上方。
 * @param props 全部窗口的统计、忙碌状态与已有操作回调。
 * @returns 卡片内部的批量窗口工具栏。
 */
export function MultiLaunchToolbar({
  total,
  selected,
  running,
  runningSelected,
  startable,
  busy,
  canClose,
  onSelect,
  onStart,
  onBringToFront,
  onClose,
}: MultiLaunchToolbarProps) {
  return (
    <div className="multi-toolbar" role="group" aria-label="批量窗口操作">
      <div className="multi-toolbar-selection">
        <div className="multi-toolbar-counts">
          <strong>
            已勾选 {selected}
            <span> / {total}</span>
          </strong>
          <span>运行中 {running} 个</span>
        </div>
        <div className="multi-actions multi-select-actions">
          <Button
            size="sm"
            variant="secondary"
            title="选择全部窗口，包含其他页"
            disabled={Boolean(busy) || total === 0}
            onClick={() => onSelect(true)}
          >
            全选
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={Boolean(busy) || total === 0}
            onClick={() => onSelect(false)}
          >
            取消全选
          </Button>
        </div>
      </div>
      <div className="multi-actions multi-batch-actions">
        <a className="multi-settings-shortcut" href="#multi-window-settings">
          查看窗口排列
        </a>
        <Button
          size="sm"
          variant="primary"
          leadingIcon={<UiIcon name="bolt" size="xs" />}
          disabled={Boolean(busy) || startable === 0}
          title={
            selected === 0
              ? '请先勾选窗口'
              : startable > 0
                ? `仅启动 ${startable} 个尚未运行的勾选窗口`
                : '没有已确认可启动的勾选窗口；运行中或状态确认中'
          }
          onClick={onStart}
        >
          启动勾选窗口
        </Button>
        <BringToFrontButton
          runningCount={runningSelected}
          busy={Boolean(busy)}
          label="前置勾选窗口"
          onBringToFront={onBringToFront}
        />
        <Button size="sm" variant="danger" disabled={Boolean(busy) || !canClose} onClick={onClose}>
          关闭勾选窗口
        </Button>
      </div>
    </div>
  );
}
