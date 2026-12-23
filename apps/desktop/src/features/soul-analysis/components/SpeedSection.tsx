/** @file 板块一（一速御魂）组装视图：整合 KPI 概览条、1~6 号位分布条、口径说明与五大分组卡片矩阵。 */
import { useMemo, useState } from 'react';
import { Input } from '@zaiji/ui';
import type { SpeedAnalysisReport, SpeedSetResult, SpeedSolveModes } from '../model/speed-types';
import { SpeedGroupMatrix } from './SpeedGroupMatrix';
import { SpeedOverviewBar } from './SpeedOverviewBar';
import { SpeedSlotDistribution } from './SpeedSlotDistribution';
import '../styles/soul-analysis-speed.css';

/** 板块一主视图入参。 */
export interface SpeedSectionProps {
  /** 板块一完整分析报告。 */
  readonly report: SpeedAnalysisReport;
  /** 当前一速分析口径开关。 */
  readonly modes: SpeedSolveModes;
  /** 更新口径开关回调（命中 / 抵抗 / 输出）。 */
  readonly onModesChange: (patch: Partial<SpeedSolveModes>) => void;
  /** 速度小数显示位数（默认 2 位）。 */
  readonly digits?: number;
  /** 点击任意一速卡片打开 6 件明细与提升建议抽屉。 */
  readonly onInspectItem: (item: SpeedSetResult) => void;
}

/**
 * 渲染「御魂分析 · 一速御魂」完整板块。
 * @param props 一速分析报告、口径配置及点击回调。
 * @returns 板块一完整界面。
 */
export function SpeedSection({
  report,
  modes,
  onModesChange,
  digits = 2,
  onInspectItem,
}: SpeedSectionProps) {
  /** searchQuery 用于在 42 张一速卡片中按套装名快速过滤。 */
  const [searchQuery, setSearchQuery] = useState('');
  /** scatterTop4 提取基础分组前 4 项严格独占散件结果。 */
  const scatterTop4 = useMemo(
    () => report.groups.basic.filter((item) => item.id.startsWith('scatter-')),
    [report.groups.basic],
  );
  const { diagnostics } = report;

  return (
    <div className="sa-speed-root">
      <SpeedOverviewBar
        overview={report.overview}
        scatterTop4={scatterTop4}
        digits={digits}
        onInspectItem={onInspectItem}
      />

      <SpeedSlotDistribution slotStats={report.overview.slotStats} digits={digits} />

      <section className="sa-panel sa-toolbar-row sa-speed-filter-bar" aria-label="一速口径与筛选">
        <div className="sa-pill-row sa-muted">
          <span>
            统计口径：六星 +15 普通与首领御魂（有效 {diagnostics.sixStarMaxCount}{' '}
            件），各套装卡片分别最优、非同时穿戴
          </span>
          {diagnostics.excludedAssistCount > 0 && (
            <span className="sa-stamp sa-num">已排除助势 {diagnostics.excludedAssistCount} 件</span>
          )}
          {diagnostics.missingRollsCount > 0 && (
            <span className="sa-stamp sa-stamp--warning sa-num">
              缺强化记录 {diagnostics.missingRollsCount} 件（不反推满速）
            </span>
          )}
        </div>
        <Input
          type="search"
          controlSize="sm"
          className="sa-speed-search"
          value={searchQuery}
          placeholder="筛选套装名称…"
          aria-label="筛选一速套装名称"
          onChange={(event) => setSearchQuery(event.target.value)}
        />
      </section>

      <SpeedGroupMatrix
        groups={report.groups}
        modes={modes}
        onModesChange={onModesChange}
        digits={digits}
        searchQuery={searchQuery}
        onInspectItem={onInspectItem}
      />
    </div>
  );
}
