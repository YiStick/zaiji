/** @file 板块一顶部 3 张一速 KPI 概览卡：散件一速、满速头/命中尾/抵抗尾直出卡、散件 1~4 速独占条。 */
import { Button } from '@zaiji/ui';
import { formatDisplayNumber } from '../../../shared/number-format';
import type { SpeedOverviewMetrics, SpeedSetResult } from '../model/speed-types';
import { SpeedHeadTailCard } from './SpeedHeadTailCard';

/** 板块一 KPI 概览条入参。 */
export interface SpeedOverviewBarProps {
  /** 顶部满速、真 17、真 16 与头尾统计。 */
  readonly overview: SpeedOverviewMetrics;
  /** 散件 1~4 速（严格独占）求解结果。 */
  readonly scatterTop4: readonly SpeedSetResult[];
  /** 速度小数精度（默认 2 位）。 */
  readonly digits?: number;
  /** 点击散件条目下钻查看 6 件明细。 */
  readonly onInspectItem?: (item: SpeedSetResult) => void;
}

/** 格式化御魂速度数值。@param speed 速度值。@param digits 保留位数。@returns 带加号的速度文本。 */
function formatSpeed(speed: number | null, digits: number): string {
  if (speed === null) return '未成套';
  return `+${formatDisplayNumber(speed, digits)}`;
}

/** 计算散件速度进度条百分比。@param speed 当前速度。@param topSpeed 散件一速上限。@returns 0~100 宽度百分比。 */
function barPercent(speed: number | null, topSpeed: number): number {
  if (speed === null || topSpeed <= 0) return 0;
  const floor = Math.max(0, topSpeed - 14);
  const ratio = ((speed - floor) / Math.max(1, topSpeed - floor)) * 100;
  return Math.max(24, Math.min(100, ratio));
}

/**
 * 渲染板块一顶部 3 张 KPI 概览卡。
 * @param props 概览指标、散件 1~4 速与查看明细回调。
 * @returns 3 列响应式 KPI 卡片区域。
 */
export function SpeedOverviewBar({
  overview,
  scatterTop4,
  digits = 2,
  onInspectItem,
}: SpeedOverviewBarProps) {
  /** scatter1 为散件一速主卡数据，fullSpeedHeadTail 固定取 5 手全中速头尾清单。 */
  const scatter1 = scatterTop4[0] ?? null;
  const fullSpeedHeadTail = overview.headTailByThreshold.full6;
  const validScatters = scatterTop4.filter((item) => item.soulSpeed !== null);
  const avgScatter =
    validScatters.length > 0
      ? validScatters.reduce((sum, item) => sum + (item.soulSpeed ?? 0), 0) / validScatters.length
      : null;
  const topSpeed = scatter1?.soulSpeed ?? 160;

  return (
    <section className="sa-speed-kpi-grid" aria-label="一速核心指标概览">
      <article className="sa-kpi-card">
        <div className="sa-toolbar-row">
          <h2 className="sa-kpi-title">散件一速（御魂速度）</h2>
          <span className="sa-stamp sa-stamp--info">不含式神基础速</span>
        </div>
        <div className="sa-kpi-hero-val">{formatSpeed(scatter1?.soulSpeed ?? null, digits)}</div>
        <div className="sa-toolbar-row sa-muted">
          <span className="sa-num">
            {scatter1?.nextIntegerTarget !== null && scatter1?.gapToNextInteger !== null
              ? `距 +${scatter1.nextIntegerTarget} 差 ${formatDisplayNumber(scatter1.gapToNextInteger, 2)}`
              : '等待凑齐六星 +15 六件'}
          </span>
          {scatter1 && onInspectItem && (
            <Button size="sm" variant="secondary" onClick={() => onInspectItem(scatter1)}>
              查看 6 件
            </Button>
          )}
        </div>
      </article>

      <SpeedHeadTailCard summary={fullSpeedHeadTail} digits={digits} />

      <article className="sa-kpi-card">
        <div className="sa-toolbar-row">
          <h2 className="sa-kpi-title">散件 1~4 速（组内独占）</h2>
          <span className="sa-muted sa-num">
            {avgScatter !== null ? `均速 +${formatDisplayNumber(avgScatter, digits)}` : '暂无均值'}
          </span>
        </div>
        <div className="sa-scatter-bars">
          {scatterTop4.map((item, index) => (
            <Button
              key={item.id}
              size="auto"
              variant="ghost"
              className="sa-scatter-bar-btn"
              onClick={() => onInspectItem?.(item)}
            >
              <span>第 {index + 1} 速</span>
              <span className="sa-bar-track" aria-hidden="true">
                <span
                  className="sa-bar-fill"
                  style={{ width: `${barPercent(item.soulSpeed, topSpeed)}%` }}
                />
              </span>
              <strong className="sa-num">{formatSpeed(item.soulSpeed, digits)}</strong>
            </Button>
          ))}
        </div>
      </article>
    </section>
  );
}
