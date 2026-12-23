/** @file 排列模式与顺向参数表单：排列方式 → 列数/间距/留白 → 网格排布策略与对齐，启动期间统一禁用编辑。 */
import { useState, type Dispatch, type SetStateAction } from 'react';
import { Input, RadioGroup } from '@zaiji/ui';
import { layoutFields } from '../model/layout-fields';
import type { LayoutSettings } from '../model/layout-types';
import { GridLayoutOptions } from './GridLayoutOptions';

/** 可选排列方式列表。 */
const LAYOUT_MODE_OPTIONS = [
  { value: 'grid', label: '整齐网格' },
  { value: 'cascade', label: '错落排列' },
  { value: 'custom', label: '自定义坐标' },
] as const;

/** 布局表单输入，坐标转换由上层统一保存。 */
interface LayoutControlsProps {
  /** 当前排列及禁用状态。 */ layout: LayoutSettings;
  busy: boolean;
  /** 更新模式、间距等表单值。 */ setLayout: Dispatch<SetStateAction<LayoutSettings>>;
  /** 切到自定义时保存当前所有窗口位置。 */ setCustomPositions: () => void;
  /** 玩家主动调整排列参数时通知上层切回计划预览。 */ onPlanEdit?: () => void;
  /** 将当前自适应网格尺寸写回勾选窗口设定。 */ onSyncAutofitSizes?: () => void;
}

/** 渲染顺向逻辑参数表单：先定排列方式与列数/间距，再微调网格排布策略与对齐。
 * @param props 固定输入和编辑回调。
 * @returns 表单控件。
 */
export function LayoutControls({
  layout,
  busy,
  setLayout,
  setCustomPositions,
  onPlanEdit,
  onSyncAutofitSizes,
}: LayoutControlsProps) {
  /** drafts 暂存正在键入的文本，防止清空输入框瞬间把非法 0 写入布局状态。 */
  const [drafts, setDrafts] = useState<Partial<Record<'columns' | 'gap' | 'margin', string>>>({});
  /** 解析输入并钳制到字段允许整数范围。@param raw 原文。@param min 下限。@param max 上限。@returns 合法整数或空。 */
  function parseBounded(raw: string, min: number, max: number): number | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const value = Number(trimmed);
    if (!Number.isFinite(value)) return null;
    return Math.max(min, Math.min(max, Math.round(value)));
  }
  return (
    <>
      <fieldset className="multi-modes" disabled={busy}>
        <legend>排列方式</legend>
        <RadioGroup
          className="multi-modes-group"
          ariaLabel="排列方式"
          disabled={busy}
          value={layout.mode}
          options={LAYOUT_MODE_OPTIONS}
          onChange={(nextMode) => {
            setDrafts({});
            if (nextMode === 'custom' && layout.mode !== 'custom') setCustomPositions();
            else {
              onPlanEdit?.();
              setLayout((previous) => ({ ...previous, mode: nextMode }));
            }
          }}
        />
      </fieldset>
      {layout.mode === 'custom' && (
        <p className="multi-layout-note">
          拖动上方画布中的窗口，或在「窗口设置」填写工作区相对坐标。
        </p>
      )}
      <div className="multi-layout-fields">
        {layoutFields.map((field) => (
          <label key={field.key}>
            {field.label}
            <Input
              type="number"
              controlSize="sm"
              min={field.min}
              max={field.max}
              step={1}
              value={drafts[field.key] ?? String(layout[field.key])}
              disabled={
                busy ||
                layout.mode === 'custom' ||
                (field.key === 'columns' && layout.mode !== 'grid')
              }
              onChange={(event) => {
                const raw = event.target.value;
                const parsed = parseBounded(raw, field.min, field.max);
                if (parsed === null) {
                  setDrafts((previous) => ({ ...previous, [field.key]: raw }));
                  return;
                }
                setDrafts((previous) => {
                  const next = { ...previous };
                  delete next[field.key];
                  return next;
                });
                onPlanEdit?.();
                setLayout((previous) => ({ ...previous, [field.key]: parsed }));
              }}
              onBlur={() => {
                setDrafts((previous) => {
                  const next = { ...previous };
                  delete next[field.key];
                  return next;
                });
              }}
            />
          </label>
        ))}
      </div>
      {layout.mode === 'grid' && (
        <GridLayoutOptions
          layout={layout}
          busy={busy}
          setLayout={setLayout}
          onPlanEdit={onPlanEdit}
          onSyncAutofitSizes={onSyncAutofitSizes}
        />
      )}
    </>
  );
}
