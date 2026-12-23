/** @file 快照摘要指标网格：诚实展示式神、御魂、结界卡与方案条目数。 */
import { formatSummaryCount, type SnapshotSummaryInfo } from '../model/snapshot-json-summary';

/** SnapshotSummaryStats 组件属性。 */
export interface SnapshotSummaryStatsProps {
  /** 快照 O(1) 轻量摘要。 */
  readonly summary: SnapshotSummaryInfo;
  /** 可选额外首格指标（如导入预览展示「覆盖数据域」数）。 */
  readonly extraStat?: { readonly label: string; readonly value: string };
  /** 可选已勾选数据域集合（用于区分「未勾选」与「未读取」）。 */
  readonly includedScopes?: ReadonlySet<string>;
}

/**
 * 渲染快照导出与导入预览共用的轻量四/五格统计网格。
 * @param props 摘要对象、可选首格指标及勾选域集合。
 * @returns 响应式统计卡片网格。
 */
export function SnapshotSummaryStats({
  summary,
  extraStat,
  includedScopes,
}: SnapshotSummaryStatsProps) {
  const has = (scope: string): boolean => (includedScopes ? includedScopes.has(scope) : true);
  const cells = [
    ...(extraStat ? [extraStat] : []),
    { label: '式神', value: formatSummaryCount(summary.heroCount, has('shikigami')) },
    { label: '御魂', value: formatSummaryCount(summary.soulCount, has('souls')) },
    { label: '结界卡', value: formatSummaryCount(summary.realmCardCount, has('realm')) },
    { label: '队伍 / 御魂方案', value: formatSummaryCount(summary.planCount, has('presets')) },
  ];

  return (
    <div className="snapshot-summary-stats">
      {cells.map((cell) => (
        <div key={cell.label} className="snapshot-stat-cell">
          <span className="snapshot-stat-label">{cell.label}</span>
          <strong className="snapshot-stat-value">{cell.value}</strong>
        </div>
      ))}
    </div>
  );
}
