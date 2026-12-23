/** @file 渲染 13 套主流输出四件套 × 4/7 列首领与散件的 PVE 输出矩阵表。 */
import { memo } from 'react';
import {
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@zaiji/ui';
import { SoulIcon } from '../../souls/display';
import { soulDisplayIdentity } from '../../souls/souls';
import type { PveMatrixCellResult, PveMatrixResult } from '../model/pve-types';
import { CompactSuitBadge } from './CompactSuitBadge';
import type { PveInspectPayload } from './pve-display-format';
import {
  formatPveMetricValue,
  formatPvePanelBrief,
  getPveTierMeta,
  resolvePveFocusKeys,
  resolvePveUpgradeMode,
} from './pve-display-format';

/** 输出矩阵表格入参。 */
export interface PveOutputMatrixProps {
  /** 矩阵计算结果；尚未完成计算时为空。 */
  readonly matrix: PveMatrixResult | null;
  /** 当前是否开启满暴约束（用于空相面灵气等无需满暴场景的副属性归因）。 */
  readonly fullCritOnly?: boolean;
  /** 当前是否开启限速（用于去提升副属性归因）。 */
  readonly hasSpeedConstraint: boolean;
  /** 数字小数位。 */
  readonly digits?: number;
  /** 点击「查看御魂」或「去提升」回调。 */
  readonly onInspect: (payload: PveInspectPayload) => void;
}

/** 渲染单个矩阵格（`React.memo` 隔离，避免工具栏切项或抽屉开关重渲染全部 91 格）。 */
const MatrixCell = memo(function MatrixCell({
  cell,
  heroName,
  canCrit,
  fullCritOnly,
  hasSpeedConstraint,
  digits,
  onInspect,
}: {
  readonly cell: PveMatrixCellResult;
  readonly heroName: string;
  readonly canCrit: boolean;
  readonly fullCritOnly: boolean;
  readonly hasSpeedConstraint: boolean;
  readonly digits: number;
  readonly onInspect: (payload: PveInspectPayload) => void;
}) {
  const { result } = cell;
  const meta = getPveTierMeta(result.tier);
  const valueText =
    result.tier === 'empty'
      ? '无解'
      : formatPveMetricValue(result.value, result.metric, result.panelMode, digits);
  const includeCrit = canCrit && fullCritOnly;
  const isNoCritAtkCdmg = !canCrit && result.metric === 'attackCritDamage';

  const openDrawer = (mode: 'view' | 'upgrade') => {
    onInspect({
      targetId: `matrix-${cell.suitId}-${cell.columnId}`,
      title: `${heroName} · ${cell.suitName} + ${cell.columnName}`,
      metricSummary: result.truncated ? `≥${valueText}（搜索截断下界）` : valueText,
      statusText: meta.label,
      statusTone: meta.tone,
      note: result.reason ?? '各格独立最优，非同时穿戴；达标/毕业线为可调参考线。',
      pieces: result.pieces,
      focusSuitId: cell.suitId,
      focusKeys: resolvePveFocusKeys(result.metric, includeCrit, hasSpeedConstraint),
      targetMode: resolvePveUpgradeMode(result.metric, includeCrit, hasSpeedConstraint),
      allowedMainAttrsBySlot: isNoCritAtkCdmg ? { 6: ['critPowerAdditionVal'] } : undefined,
      allowedInnateAttrs: isNoCritAtkCdmg ? ['attackAdditionRate'] : undefined,
      mode,
    });
  };

  return (
    <TableCell className={`pve-cell pve-cell--${result.tier}`}>
      <div className="pve-cell-top">
        <span className="pve-cell-val">{result.truncated ? `≥${valueText}` : valueText}</span>
        <span className={meta.stampClass}>{meta.label}</span>
      </div>
      <div className="pve-cell-sub">{formatPvePanelBrief(result, 1)}</div>
      <div className="pve-mini-actions">
        <Button
          size="xs"
          variant="ghost"
          className="pve-mini-btn"
          disabled={result.pieces.length === 0}
          onClick={() => openDrawer('view')}
        >
          查看御魂
        </Button>
        <Button
          size="xs"
          variant="ghost"
          className="pve-mini-btn"
          onClick={() => openDrawer('upgrade')}
        >
          去提升
        </Button>
      </div>
    </TableCell>
  );
});

/**
 * 渲染 13 套输出四件套 × 横向两件套列 + 右侧综合参考均值的完整输出矩阵。
 * @param props 矩阵数据与交互回调。
 * @returns 响应式独立滚动的输出矩阵区块。
 */
export const PveOutputMatrix = memo(function PveOutputMatrix({
  matrix,
  fullCritOnly = true,
  hasSpeedConstraint,
  digits = 2,
  onInspect,
}: PveOutputMatrixProps) {
  if (!matrix) {
    return (
      <section className="sa-panel">
        <p className="sa-muted">暂无 PVE 输出矩阵结果，请点击上方「计算」开始批量求解。</p>
      </section>
    );
  }

  return (
    <section className="pve-stack" aria-label="PVE 输出矩阵">
      <Table
        ariaLabel="PVE 输出矩阵"
        containerClassName="pve-matrix-scroll"
        className="pve-matrix-table"
      >
        <TableHead>
          <TableRow>
            <TableHeaderCell>输出四件套（13 套）</TableHeaderCell>
            {matrix.columns.map((col) => (
              <TableHeaderCell key={col.id}>
                <CompactSuitBadge suitId={col.suitId} suitName={col.name} size="md" />
              </TableHeaderCell>
            ))}
            <TableHeaderCell>综合均值</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {matrix.rows.map((row) => {
            const identity = soulDisplayIdentity({ suitId: row.suitId, name: row.suitName });
            const avgText =
              row.averageValue === null
                ? '—'
                : formatPveMetricValue(row.averageValue, matrix.metric, matrix.panelMode, digits);
            return (
              <TableRow key={row.suitId}>
                <TableCell className="pve-suit-cell">
                  <div className="pve-suit-row-head">
                    <SoulIcon name={identity.name} src={identity.soulIcon} />
                    <div className="pve-suit-row-meta">
                      <div className="pve-suit-name">
                        <span>{row.suitName}</span>
                        <span className="pve-mode-tag">{row.tier}</span>
                      </div>
                      <div className="pve-cell-sub sa-num">
                        达标 {row.qualifiedCount}/{row.cells.length} · 毕业 {row.graduatedCount}
                      </div>
                    </div>
                  </div>
                </TableCell>
                {row.cells.map((cell) => (
                  <MatrixCell
                    key={`${row.suitId}-${cell.columnId}`}
                    cell={cell}
                    heroName={matrix.heroName}
                    canCrit={matrix.canCrit}
                    fullCritOnly={fullCritOnly}
                    hasSpeedConstraint={hasSpeedConstraint}
                    digits={digits}
                    onInspect={onInspect}
                  />
                ))}
                <TableCell className="pve-suit-cell">
                  <div className="pve-cell-val">{avgText}</div>
                  <div className="pve-cell-sub">有效格参考均值</div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </section>
  );
});
