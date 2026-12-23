/** @file 板块一 1~6 号位满速、真 17、假 17、真 16 与最高副速度横向统计表格，自动高亮最薄弱号位。 */
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '@zaiji/ui';
import { formatDisplayNumber } from '../../../shared/number-format';
import type { SlotSpeedSummary } from '../model/speed-types';
import '../styles/soul-analysis-speed-table.css';

/** 分号位满速统计表格入参。 */
export interface SpeedSlotDistributionProps {
  /** 1~6 号位逐位高速分布统计。 */
  readonly slotStats: readonly SlotSpeedSummary[];
  /** 速度小数精度（默认 2 位）。 */
  readonly digits?: number;
}

/** 计数统计行定义，用于批量渲染 1~6 号位件数与合计列。 */
interface CountMetricRow {
  /** 行稳定标识。 */
  readonly key: string;
  /** 指标中文名称。 */
  readonly label: string;
  /** 从单号位统计对象读取件数的提取函数。 */
  readonly pick: (slot: SlotSpeedSummary) => number;
}

/** 四档高速计数行配置。 */
const COUNT_METRIC_ROWS: readonly CountMetricRow[] = [
  { key: 'full', label: '满速御魂（5 手全中速）', pick: (slot) => slot.fullSpeedCount },
  { key: 'true17', label: '真 17（≥ 17.000）', pick: (slot) => slot.true17Count },
  { key: 'fake17', label: '假 17（16.5~16.999）', pick: (slot) => slot.fake17Count },
  { key: 'true16', label: '真 16（> 16.000）', pick: (slot) => slot.true16Count },
];

/** 找出最高副速最低的瓶颈号位。@param slotStats 六个号位统计。@returns 瓶颈号位编号或空值。 */
function findWeakestSlot(slotStats: readonly SlotSpeedSummary[]): number | null {
  if (slotStats.length === 0) return null;
  let weakest = slotStats[0];
  for (const stat of slotStats) {
    if (stat.maxSubSpeed < weakest.maxSubSpeed) weakest = stat;
  }
  return weakest.position;
}

/** 计算有效号位最高副速的平均值。@param slotStats 六个号位统计。@returns 均速或空值。 */
function averageMaxSubSpeed(slotStats: readonly SlotSpeedSummary[]): number | null {
  const valid = slotStats.filter((slot) => slot.maxSubSpeed > 0);
  if (valid.length === 0) return null;
  return valid.reduce((sum, slot) => sum + slot.maxSubSpeed, 0) / valid.length;
}

/**
 * 渲染 1~6 号位满速与高速分布横向统计表格。
 * @param props 分号位统计数组与显示精度。
 * @returns 带最薄弱号位高亮与合计/均值列的统计表格面板。
 */
export function SpeedSlotDistribution({ slotStats, digits = 2 }: SpeedSlotDistributionProps) {
  /** weakestSlot 用于标注短板号位，avgMax 用于末列展示六号位平均最高副速。 */
  const weakestSlot = findWeakestSlot(slotStats);
  const avgMax = averageMaxSubSpeed(slotStats);

  return (
    <section className="sa-panel" aria-label="各位置满速分布">
      <div className="sa-toolbar-row">
        <div className="sa-pill-row">
          <h2 className="section-title">各位置满速分布（1~6 号位）</h2>
          {weakestSlot !== null && (
            <span className="sa-stamp sa-stamp--danger">当前最薄弱：{weakestSlot} 号位</span>
          )}
        </div>
        <span className="sa-muted">2 号位满速统计仅计主属性为速度（+57）的六星 +15 御魂</span>
      </div>

      <Table
        ariaLabel="各位置满速分布"
        containerClassName="sa-slot-table-wrap"
        className="sa-slot-table"
      >
        <TableHead>
          <TableRow>
            <TableHeaderCell scope="col">统计指标</TableHeaderCell>
            {slotStats.map((slot) => {
              const isWeak = slot.position === weakestSlot;
              return (
                <TableHeaderCell
                  key={slot.position}
                  scope="col"
                  className={isWeak ? 'sa-slot-col--weak' : undefined}
                >
                  {slot.position} 号位{slot.position === 2 ? '（主速）' : ''}
                </TableHeaderCell>
              );
            })}
            <TableHeaderCell scope="col">合计 / 均值</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          <TableRow>
            <TableHeaderCell scope="row">最高副速</TableHeaderCell>
            {slotStats.map((slot) => {
              const isWeak = slot.position === weakestSlot;
              const speedText =
                slot.maxSubSpeed > 0 ? `+${formatDisplayNumber(slot.maxSubSpeed, digits)}` : '—';
              return (
                <TableCell
                  key={slot.position}
                  className={isWeak ? 'sa-slot-cell--weak' : undefined}
                >
                  <span className="sa-slot-max-wrap">
                    <span>{speedText}</span>
                    {isWeak && <span className="sa-stamp sa-stamp--danger">最薄弱</span>}
                  </span>
                </TableCell>
              );
            })}
            <TableCell className="sa-slot-cell--summary">
              {avgMax !== null ? `均值 +${formatDisplayNumber(avgMax, digits)}` : '—'}
            </TableCell>
          </TableRow>

          {COUNT_METRIC_ROWS.map((row) => {
            const total = slotStats.reduce((sum, slot) => sum + row.pick(slot), 0);
            return (
              <TableRow key={row.key}>
                <TableHeaderCell scope="row">{row.label}</TableHeaderCell>
                {slotStats.map((slot) => {
                  const count = row.pick(slot);
                  const isWeak = slot.position === weakestSlot;
                  const valueClass = count > 0 ? 'sa-slot-num--hit' : 'sa-slot-num--zero';
                  return (
                    <TableCell
                      key={slot.position}
                      className={isWeak ? 'sa-slot-col--weak' : undefined}
                    >
                      <span className={valueClass}>{count}</span>
                    </TableCell>
                  );
                })}
                <TableCell className="sa-slot-cell--summary">{total}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </section>
  );
}
