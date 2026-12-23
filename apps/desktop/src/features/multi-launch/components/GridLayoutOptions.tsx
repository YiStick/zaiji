/** @file 整齐网格专属策略与对齐区：紧跟列数/间距之后，呈现精简清晰的「排布策略 + 对齐方式」。 */
import type { Dispatch, SetStateAction } from 'react';
import { Button, Checkbox, SegmentedControl, type SegmentedOption } from '@zaiji/ui';
import { resolveGridOptions } from '../model/grid-preview';
import type { GridAlign, GridStyle, LayoutSettings } from '../model/layout-types';

/** 网格排布三模式选项。 */
const GRID_STYLE_OPTIONS: readonly SegmentedOption<GridStyle>[] = [
  { value: 'columns', label: '均分列槽' },
  { value: 'compact', label: '紧凑集中' },
  { value: 'autofit', label: '自适应网格' },
];

/** 水平对齐精简选项（适应窄侧栏双列并排）。 */
const ALIGN_X_OPTIONS: readonly SegmentedOption<GridAlign>[] = [
  { value: 'start', label: '左' },
  { value: 'center', label: '中' },
  { value: 'end', label: '右' },
];

/** 垂直对齐精简选项（适应窄侧栏双列并排）。 */
const ALIGN_Y_OPTIONS: readonly SegmentedOption<GridAlign>[] = [
  { value: 'start', label: '上' },
  { value: 'center', label: '中' },
  { value: 'end', label: '下' },
];

/** GridLayoutOptions 组件输入契约。 */
interface GridLayoutOptionsProps {
  /** 当前排列参数。 */
  readonly layout: LayoutSettings;
  /** 启动或排列忙碌时禁用切换。 */
  readonly busy: boolean;
  /** 更新排列参数回调。 */
  readonly setLayout: Dispatch<SetStateAction<LayoutSettings>>;
  /** 编辑参数时通知上层切回计划预览。 */
  readonly onPlanEdit?: () => void;
  /** 可选将当前自适应网格计算出的尺寸批量写回已勾选窗口设定。 */
  readonly onSyncAutofitSizes?: () => void;
}

/** 渲染整齐网格的排布策略分段、精简双列对齐与自适应 16:9 开关。 */
export function GridLayoutOptions({
  layout,
  busy,
  setLayout,
  onPlanEdit,
  onSyncAutofitSizes,
}: GridLayoutOptionsProps) {
  const opts = resolveGridOptions(layout);

  function updateGrid(patch: Partial<LayoutSettings>): void {
    onPlanEdit?.();
    setLayout((previous) => ({ ...previous, ...patch }));
  }

  return (
    <div className="multi-grid-options" role="group" aria-label="整齐网格排布选项">
      <div className="multi-grid-control-block">
        <span className="multi-grid-sublabel">排布策略</span>
        <SegmentedControl
          ariaLabel="网格排布"
          size="compact"
          disabled={busy}
          value={opts.gridStyle}
          options={GRID_STYLE_OPTIONS}
          onChange={(gridStyle) => updateGrid({ gridStyle })}
        />
      </div>

      <div className="multi-grid-align-row">
        <div className="multi-grid-control-block">
          <span className="multi-grid-sublabel">
            {opts.gridStyle === 'compact' ? '水平对齐' : '列内对齐'}
          </span>
          <SegmentedControl
            ariaLabel="水平对齐"
            size="compact"
            disabled={busy}
            value={opts.alignX}
            options={ALIGN_X_OPTIONS}
            onChange={(alignX) => updateGrid({ alignX })}
          />
        </div>
        <div className="multi-grid-control-block">
          <span className="multi-grid-sublabel">垂直对齐</span>
          <SegmentedControl
            ariaLabel="垂直对齐"
            size="compact"
            disabled={busy}
            value={opts.alignY}
            options={ALIGN_Y_OPTIONS}
            onChange={(alignY) => updateGrid({ alignY })}
          />
        </div>
      </div>

      {opts.gridStyle === 'autofit' && (
        <div className="multi-grid-autofit-bar">
          <Checkbox
            label="保持 16:9 画面比例（不覆写原窗口设定）"
            checked={opts.keepAspect}
            disabled={busy}
            onChange={(keepAspect) => updateGrid({ keepAspect })}
          />
          {onSyncAutofitSizes && (
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              title="将当前自适应计算出的窗口宽高写入勾选窗口的设定配置"
              onClick={onSyncAutofitSizes}
            >
              同步为设定尺寸
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
