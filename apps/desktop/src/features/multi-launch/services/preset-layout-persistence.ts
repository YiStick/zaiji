/** @file 多开方案的默认排列参数与未受信任排列字段归一化校验。 */
import type { LayoutSettings } from '../model/layout-types';

/** 旧版兼容默认排列参数（老方案缺失网格细分字段时保持紧凑左上零变化）。 */
export const defaultPresetLayout: LayoutSettings = { mode: 'grid', columns: 2, gap: 0, margin: 0 };

/** 新建多开方案默认采用「工作区均分列槽 + 水平居中 + 垂直靠上」，老方案兼容沿用紧凑左上。 */
export const defaultNewPresetLayout: LayoutSettings = {
  mode: 'grid',
  columns: 2,
  gap: 0,
  margin: 0,
  gridStyle: 'columns',
  alignX: 'center',
  alignY: 'start',
  keepAspect: true,
};

/** 校验并归一化单个排列参数，非法字段回退安全默认值。
 * @param value 未受信任的排列对象。
 * @returns 合法的排列参数。
 */
export function sanitizeLayout(value: unknown): LayoutSettings {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return { ...defaultPresetLayout };
  const record = value as Record<string, unknown>;
  const mode =
    record.mode === 'cascade' || record.mode === 'custom' || record.mode === 'grid'
      ? record.mode
      : 'grid';
  const columns =
    typeof record.columns === 'number' && Number.isInteger(record.columns)
      ? Math.max(1, Math.min(50, record.columns))
      : 2;
  const gap =
    typeof record.gap === 'number' && Number.isInteger(record.gap)
      ? Math.max(0, Math.min(200, record.gap))
      : 0;
  const margin =
    typeof record.margin === 'number' && Number.isInteger(record.margin)
      ? Math.max(0, Math.min(500, record.margin))
      : 0;
  const gridStyle =
    record.gridStyle === 'columns' ||
    record.gridStyle === 'compact' ||
    record.gridStyle === 'autofit'
      ? record.gridStyle
      : undefined;
  const parseAlign = (val: unknown) =>
    val === 'start' || val === 'center' || val === 'end' ? val : undefined;
  const alignX = parseAlign(record.alignX);
  const alignY = parseAlign(record.alignY);
  const keepAspect = typeof record.keepAspect === 'boolean' ? record.keepAspect : undefined;
  return {
    mode,
    columns,
    gap,
    margin,
    ...(gridStyle !== undefined ? { gridStyle } : {}),
    ...(alignX !== undefined ? { alignX } : {}),
    ...(alignY !== undefined ? { alignY } : {}),
    ...(keepAspect !== undefined ? { keepAspect } : {}),
  };
}
