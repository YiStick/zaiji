/** @file 渲染账号分类横向可滚动表格（ScrollTableBox）、当前页与空态。 */
import { memo, useMemo } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '@zaiji/ui';
import type { DataRow } from '../../../shared/types/account-types';
import { cols } from '../model/view-config';
import { DataTableCell } from './DataTableCell';

/** 由上层卡片组件展示的分类集合，表格仅负责空态提示。 */
const CARD_VIEW_TABS = new Set(['souls', 'fragments', 'skin_fragments', 'hunlings', 'roles']);

/** 表格所需的分类数据和已经校正的分页信息。 */
interface DataTableProps {
  /** 当前数据分类；卡片分类只由此组件提供空态容器。 */
  readonly tab: string;
  /** 当前筛选后的完整结果，用于分页及识别未知结界卡星级。 */
  readonly rows: DataRow[];
  /** 从零开始的有效页码。 */
  readonly current: number;
  /** 当前分类的每页条目数。 */
  readonly pageSize: number;
  /** 原始分类数据缺失；与已读取但筛选结果为空分开提示。 */
  readonly unavailable: boolean;
}

/**
 * 展示当前页，未知星级仍以独立列保留数量。
 * @param props 分类 tab、筛选结果 rows、分页 current/pageSize 与缺失标记 unavailable。
 * @returns 横向可滚动宽表或卡片分类共用的空态容器。
 */
export const DataTable = memo(function DataTable({
  tab,
  rows,
  current,
  pageSize,
  unavailable,
}: DataTableProps) {
  const visibleCols = useMemo<[string, string][]>(
    () =>
      tab === 'realm_cards' && rows.some((row) => (row.unknownStar ?? 0) > 0)
        ? [
            ...cols.realm_cards.slice(0, -1),
            ['unknownStar', '星级未知'],
            ...cols.realm_cards.slice(-1),
          ]
        : (cols[tab] ?? []),
    [tab, rows],
  );
  const cardView = CARD_VIEW_TABS.has(tab);
  const pageRows = useMemo(
    () => rows.slice(current * pageSize, (current + 1) * pageSize),
    [rows, current, pageSize],
  );

  return (
    <div className={`table-wrap ${tab === 'items' ? 'resource-table' : ''}`}>
      {!cardView && (
        <Table ariaLabel="资产分类数据表">
          <TableHead>
            <TableRow>
              {visibleCols.map(([field, label]) => (
                <TableHeaderCell key={field}>{label}</TableHeaderCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {pageRows.map((row, index) => (
              <TableRow key={row.heroUid ?? row.uid ?? row.id ?? current * pageSize + index}>
                {visibleCols.map(([field]) => (
                  <TableCell key={field}>
                    <DataTableCell tab={tab} field={field} row={row} />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {!rows.length && (
        <div className="empty-table">
          {unavailable ? '数据尚未读取或读取失败，请重新读取账号。' : '没有找到符合条件的数据'}
        </div>
      )}
    </div>
  );
});
