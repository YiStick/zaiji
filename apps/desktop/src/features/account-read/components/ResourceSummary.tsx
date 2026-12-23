/** @file 汇总资源明细中已读取、持有和名称缺失的条目数。 */
import type { DataRow } from '../../../shared/types/account-types';

/** ResourceSummary 的输入与交互契约，各字段保留业务说明。 */
interface ResourceSummaryProps {
  items: DataRow[] | null | undefined;
}

/**
 * 说明资源明细的覆盖范围，不将不同单位的数量相加。
 * @param props 当前快照的资源条目。
 * @returns 资源读取概况，未读取时不显示统计。
 */
export function ResourceSummary({ items }: ResourceSummaryProps) {
  if (!items) return null;
  /** held、zero、unknown 分别是持有、零数量和缺少名称的条目数。 */
  const held = items.filter((item) => typeof item.amount === 'number' && item.amount > 0).length;
  const zero = items.filter((item) => item.amount === 0).length;
  const unknown = items.filter((item) => !item.name).length;
  return (
    <div className="resource-summary">
      已读取 {items.length.toLocaleString()} 条 · 数量大于零 {held.toLocaleString()} 条 · 数量为零{' '}
      {zero.toLocaleString()} 条 · 名称未识别 {unknown.toLocaleString()} 条
    </div>
  );
}
