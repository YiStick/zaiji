/** @file 工作台多开方案下拉菜单的单行条目，展示名称、排列方式、一键启动、前置与运行中危险关闭。 */
import { Button } from '@zaiji/ui';
import {
  BringToFrontButton,
  evaluatePresetRunState,
  presetModeLabel,
  type MultiPreset,
  type PresetMiniPreview,
  type PresetRunSummary,
} from '../../multi-launch/presets';

/** 方案菜单行的展示与交互契约。 */
interface WorkbenchPresetMenuItemProps {
  /** 当前行对应的方案。 */
  readonly preset: MultiPreset;
  /** 该方案的迷你预览数据（用于判断显示器是否离线）。 */
  readonly preview: PresetMiniPreview;
  /** 该方案勾选窗口的聚合运行状态。 */
  readonly summary: PresetRunSummary;
  /** 是否为当前正在预览的活动行。 */
  readonly isActive: boolean;
  /** 是否已配置有效游戏目录与当前是否正忙。 */
  readonly rootConfigured: boolean;
  readonly isBusy: boolean;
  /** 悬停或键盘聚焦时切换旁侧预览目标。 */
  readonly onPreview: (id: string) => void;
  /** 按方案一键启动或补启剩余窗口。 */
  readonly onLaunch: (preset: MultiPreset) => void;
  /** 将该方案下正在运行的勾选窗口一键前置到前台。 */
  readonly onBringToFront: (preset: MultiPreset) => void;
  /** 请求关闭该方案下正在运行的窗口（由上层弹出二次确认）。 */
  readonly onRequestClose: (preset: MultiPreset) => void;
}

/**
 * 渲染下拉列表中的单个多开方案条目。
 * @param props 方案信息、运行状态与启停/前置回调。
 * @returns 带排列方式、一键启动、前置与运行中关闭按钮的精简列表项。
 */
export function WorkbenchPresetMenuItem({
  preset,
  preview,
  summary,
  isActive,
  rootConfigured,
  isBusy,
  onPreview,
  onLaunch,
  onBringToFront,
  onRequestClose,
}: WorkbenchPresetMenuItemProps) {
  /** 复用共享多开方案运行态评估，统一核验可启动前提与操作文案。 */
  const { canLaunch, launchLabel: actionLabel } = evaluatePresetRunState({
    preset,
    summary,
    rootConfigured,
    isBusy,
    monitorOffline: preview.monitorOffline,
  });

  return (
    <li
      className={`wb-launcher-item${isActive ? ' is-active' : ''}`}
      onMouseEnter={() => onPreview(preset.id)}
      onFocus={() => onPreview(preset.id)}
    >
      <div className="wb-launcher-item-info">
        <span className="wb-launcher-item-name" title={preset.name}>
          {preset.name}
        </span>
        <span className="wb-launcher-item-mode">{presetModeLabel(preset.layout.mode)}</span>
      </div>
      <div className="wb-launcher-item-actions">
        <Button
          size="sm"
          variant="secondary"
          className="wb-launcher-row-btn"
          disabled={!canLaunch}
          aria-label={`${actionLabel} ${preset.name}`}
          onClick={() => onLaunch(preset)}
        >
          {actionLabel}
        </Button>
        {summary.running > 0 && (
          <>
            <BringToFrontButton
              runningCount={summary.running}
              busy={isBusy}
              label="前置"
              targetName={preset.name}
              size="compact"
              onBringToFront={() => onBringToFront(preset)}
            />
            <Button
              size="sm"
              variant="danger"
              className="wb-launcher-row-btn wb-danger-btn"
              disabled={isBusy}
              aria-label={`关闭 ${preset.name}`}
              onClick={() => onRequestClose(preset)}
            >
              关闭
            </Button>
          </>
        )}
      </div>
    </li>
  );
}
