/** @file 常驻魂本双轨横评图：9 档魂本按有花车 4+1 vs 无花车含痴分组，叠加月活 300 基准虚线。 */
import { memo } from 'react';
import { DROP_RATE_ATTRIBUTION } from '../data/soul-drop-guide';
import { DROP_RATE_BENCHMARK_300 } from '../data/soul-drop-priority';
import {
  getBenchmarkBarPercent,
  getDropRateMatchState,
  getDungeonBarPercent,
  groupDungeonsByTrack,
} from '../model/drop-rate-calc';
import type {
  DropRateDungeonItem,
  DropRateGoalId,
  DropRateMatchState,
  DropRateMetricMode,
} from '../model/drop-rate-types';
import '../styles/drop-rate-badges.css';
import '../styles/drop-rate-chart-bars.css';
import '../styles/drop-rate-chart.css';

/** 模块级预聚合的 5 组双轨对比行，避免组件挂载或切换渲染重复分组。 */
const DUNGEON_TRACK_GROUPS = groupDungeonsByTrack();

/** 两种口径对应的月活 300 基准虚线横向百分比，模块初始化时预计算。 */
const BENCHMARK_PERCENT_BY_MODE: Readonly<Record<DropRateMetricMode, number>> = {
  per100: getBenchmarkBarPercent('per100'),
  staminaPerSix: getBenchmarkBarPercent('staminaPerSix'),
};

/** 常驻魂本双轨横评组件的输入参数。 */
interface DropRateDungeonCompareProps {
  /** 当前选中的玩家目标速配标识。 */
  readonly goalId: DropRateGoalId;
  /** 当前指标单位口径。 */
  readonly metricMode: DropRateMetricMode;
}

/** 按目标匹配状态返回魂本行修饰类名。@param state 三态匹配结果。@returns 行修饰类名。 */
function rowStateClass(state: DropRateMatchState): string {
  if (state === 'recommended') return 'dr-track-row--highlighted';
  if (state === 'muted') return 'dr-track-row--muted';
  return '';
}

/** 按魂本档位类型返回条形填充类名。@param item 常驻魂本条目。@returns 填充条类名。 */
function fillVariantClass(item: DropRateDungeonItem): string {
  if (item.hasCart) return 'dr-track-fill--cart';
  if (item.isLowTier) return 'dr-track-fill--low';
  return 'dr-track-fill--normal';
}

/** 单条魂本横评轨道，含状态标签、比例条、月活 300 基准虚线与双口径读数。@param props 条目、口径及基准位置。@returns 轨道行。 */
const DungeonTrackLine = memo(function DungeonTrackLine({
  item,
  metricMode,
  benchmarkPercent,
}: {
  readonly item: DropRateDungeonItem;
  readonly metricMode: DropRateMetricMode;
  readonly benchmarkPercent: number;
}) {
  /** barPercent 随口径统一换算，越靠右代表每体力产出越高。 */
  const barPercent = getDungeonBarPercent(item, metricMode);
  const primaryText = metricMode === 'per100' ? item.per100Label : item.staminaPerSixLabel;
  const secondaryText = metricMode === 'per100' ? item.staminaPerSixLabel : item.per100Label;
  const tagClass = item.hasCart ? 'dr-track-tag dr-track-tag--cart' : 'dr-track-tag';

  return (
    <div className="dr-track-line" data-dungeon-id={item.id}>
      <span className={tagClass}>{item.trackLabel}</span>
      <div className="dr-track-rail">
        <div
          className={`dr-track-fill ${fillVariantClass(item)}`}
          style={{ width: `${barPercent}%` }}
        />
        <div
          className="dr-benchmark-tick"
          style={{ left: `${benchmarkPercent}%` }}
          title={`${DROP_RATE_BENCHMARK_300.label}基准线`}
        />
      </div>
      <div className="dr-track-val">
        {primaryText}
        <small>{secondaryText}</small>
      </div>
    </div>
  );
});

/** 展示 9 档常驻魂本有花车 4+1 vs 无花车常态对比与单刷警示。@param props 目标与口径。@returns 魂本横评面板。 */
export const DropRateDungeonCompare = memo(function DropRateDungeonCompare({
  goalId,
  metricMode,
}: DropRateDungeonCompareProps) {
  /** benchmarkPercent 直接查预计算表，isPer100 控制基准横幅文案。 */
  const benchmarkPercent = BENCHMARK_PERCENT_BY_MODE[metricMode];
  const isPer100 = metricMode === 'per100';

  return (
    <section className="dr-panel" aria-label="常驻魂本双轨横评">
      <div className="dr-section-head">
        <div>
          <h2>常驻魂本横评：有花车 4+1 vs 无花车常态</h2>
          <p>
            统一口径：组队 + 开御魂加成 + 含痴卷折算（对照「{DROP_RATE_BENCHMARK_300.label}
            」基准线一眼看清断层）。
          </p>
        </div>
        <div className="dr-chart-legend" aria-hidden="true">
          <span className="dr-legend-item">
            <span className="dr-legend-swatch dr-legend-swatch--cart" />
            有花车 4+1
          </span>
          <span className="dr-legend-item">
            <span className="dr-legend-swatch dr-legend-swatch--normal" />
            无花车常态（含痴）
          </span>
          <span className="dr-legend-item">
            <span className="dr-legend-line" />
            普通 300 基准
          </span>
        </div>
      </div>

      <div className="dr-dual-chart-wrap">
        <div className="dr-benchmark-header">
          {isPer100 ? (
            <>
              <span>
                绿色虚线基准：
                <strong>
                  {DROP_RATE_BENCHMARK_300.label} = {DROP_RATE_BENCHMARK_300.per100Label} 六星 / 100
                  体
                </strong>
                （可单刷 · 全池 · 经验远超魂本）
              </span>
              <span>低于此线的魂本普遍不建议日常裸刷</span>
            </>
          ) : (
            <>
              <span>
                绿色虚线基准：
                <strong>
                  {DROP_RATE_BENCHMARK_300.label} = {DROP_RATE_BENCHMARK_300.staminaPerSixLabel} /
                  个六星
                </strong>
                （条越长表示越省体、性价比越高）
              </span>
              <span>越靠右越省体力</span>
            </>
          )}
        </div>

        <div className="dr-dungeon-list">
          {DUNGEON_TRACK_GROUPS.map((group) => {
            /** matchState 反映该副本分组是否契合当前目标速配。 */
            const matchState = getDropRateMatchState(group.groupId, goalId);
            return (
              <div
                key={group.groupId}
                className={`dr-track-row ${rowStateClass(matchState)}`.trim()}
                data-dungeon-group={group.groupId}
                data-match-state={matchState}
              >
                <div className="dr-track-name">
                  <h3>{group.name}</h3>
                  <p>{group.desc}</p>
                </div>
                <div className="dr-track-bars">
                  {group.cartItem && (
                    <DungeonTrackLine
                      item={group.cartItem}
                      metricMode={metricMode}
                      benchmarkPercent={benchmarkPercent}
                    />
                  )}
                  <DungeonTrackLine
                    item={group.normalItem}
                    metricMode={metricMode}
                    benchmarkPercent={benchmarkPercent}
                  />
                  <div className="dr-track-verdict">
                    <span>{group.verdict}</span>
                    {group.correctedBadge && (
                      <span className="dr-corrected-pill">{group.correctedBadge}</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="dr-solo-warning">
        <strong>单刷警示与核正说明：</strong>
        {DROP_RATE_ATTRIBUTION.soloWarning}
      </div>
    </section>
  );
});
