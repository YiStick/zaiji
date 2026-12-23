/** @file 将已筛选和分页的御魂原始记录交给公共卡片，并支持点击滑出右侧详情抽屉。 */
import { memo } from 'react';
import type { DataRow } from '../../../shared/types/account-types';
import { SoulPieceCard } from '../../souls/display';
import '../styles/soul-grid.css';

/** 网格只消费当前页，不自行建立另一套筛选或分页状态。 */
interface SoulGridProps {
  /** rows 由账号分类转换生成，sourceSoul 指向未经显示格式化的读取记录。 */
  readonly rows: readonly DataRow[];
  /** 点击单枚御魂卡片打开右侧详情抽屉回调。 */
  readonly onInspectSoul?: (row: DataRow) => void;
}

/** 展示御魂卡片网格。@param props 当前页原始御魂行。@returns 公共卡片列表。 */
export const SoulGrid = memo(function SoulGrid({ rows, onInspectSoul }: SoulGridProps) {
  return (
    <div
      className="account-soul-grid z-responsive-grid"
      data-preset="cards"
      role="group"
      aria-label="御魂卡片列表"
    >
      {rows.map((row, index) => (
        <div
          key={row.uid ?? index}
          onClick={onInspectSoul ? () => onInspectSoul(row) : undefined}
          style={onInspectSoul ? { cursor: 'pointer', display: 'grid' } : { display: 'grid' }}
        >
          <SoulPieceCard
            soul={row.sourceSoul}
            as="article"
            label={`${row.name ?? '未识别御魂'} · ${row.position ?? '未知号位'}`}
          />
        </div>
      ))}
    </div>
  );
});
