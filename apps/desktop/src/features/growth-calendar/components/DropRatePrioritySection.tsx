/** @file 优先刷取决策卡片区：2×2 四大周常与 3 列限时/日常卡片，支持目标高亮与永生之海日历联动。 */
import { memo } from 'react';
import { Button } from '@zaiji/ui';
import { DROP_RATE_PRIORITY_ITEMS } from '../data/soul-drop-priority';
import type { CalendarWeekday } from '../model/calendar-week';
import { formatDropRateMetric, getDropRateMatchState } from '../model/drop-rate-calc';
import type {
  DropRateGoalId,
  DropRateMatchState,
  DropRateMetricMode,
  DropRatePriorityItem,
} from '../model/drop-rate-types';
import '../styles/drop-rate-badges.css';
import '../styles/drop-rate-cards.css';

/** 模块级预分组的四大周常条目，避免每次交互渲染重复过滤数组。 */
const WEEKLY_PRIORITY_ITEMS: readonly DropRatePriorityItem[] = DROP_RATE_PRIORITY_ITEMS.filter(
  (item) => item.tier === 'weekly',
);

/** 模块级预分组的限时高收益与日常主力条目。 */
const ACTIVITY_PRIORITY_ITEMS: readonly DropRatePriorityItem[] = DROP_RATE_PRIORITY_ITEMS.filter(
  (item) => item.tier !== 'weekly',
);

/** 优先刷取决策卡片区的输入参数。 */
interface DropRatePrioritySectionProps {
  /** 当前选中的玩家目标速配标识。 */
  readonly goalId: DropRateGoalId;
  /** 当前指标单位口径。 */
  readonly metricMode: DropRateMetricMode;
  /** 从推荐日按钮切回每日御魂日历并定位到指定星期。 */
  readonly onJumpToWeekday: (weekday: CalendarWeekday) => void;
}

/** 星期标识到中文简称的映射，供永生之海快捷跳日历按钮使用。 */
const weekdayShortLabel: Readonly<Record<CalendarWeekday, string>> = {
  mon: '周一',
  tue: '周二',
  wed: '周三',
  thu: '周四',
  fri: '周五',
  sat: '周六',
  sun: '周日',
};

/** 按目标匹配状态返回卡片修饰类名。@param state 三态匹配结果。@returns 卡片修饰类名。 */
function cardStateClass(state: DropRateMatchState): string {
  if (state === 'recommended') return 'dr-card--recommended';
  if (state === 'muted') return 'dr-card--muted';
  return '';
}

/** 按条目效率与待核实状态返回主指标修饰类名。@param item 优先刷取条目。@returns 指标修饰类名。 */
function kpiStateClass(item: DropRatePriorityItem): string {
  if (item.isPending) return 'dr-kpi-main--pending';
  if (item.isTopEfficiency) return 'dr-kpi-main--top';
  return '';
}

/** 单张决策卡片，展示口径徽章、主副指标、额度消耗与可选日历联动。@param props 卡片状态与回调。@returns 决策卡片元素。 */
const PriorityDecisionCard = memo(function PriorityDecisionCard({
  item,
  matchState,
  metricMode,
  onJumpToWeekday,
}: {
  readonly item: DropRatePriorityItem;
  readonly matchState: DropRateMatchState;
  readonly metricMode: DropRateMetricMode;
  readonly onJumpToWeekday: (weekday: CalendarWeekday) => void;
}) {
  /** metric 随口径切换动态更新主副读数，状态类由父级传入的匹配三态决定。 */
  const metric = formatDropRateMetric(item, metricMode);
  const stateClass = cardStateClass(matchState);
  const kpiClass = kpiStateClass(item);

  return (
    <article
      className={`dr-card ${stateClass}`.trim()}
      data-priority-id={item.id}
      data-match-state={matchState}
    >
      <div className="dr-card-top">
        <div className="dr-card-title-group">
          <h3 className="dr-card-title">{item.name}</h3>
          <p className="dr-card-sub">{item.subtitle}</p>
        </div>
        <div className="dr-card-badges">
          {matchState === 'recommended' && (
            <span className="dr-badge dr-badge--match">契合目标</span>
          )}
          <span className={`dr-badge dr-badge--${item.badgeTone}`}>{item.badgeLabel}</span>
        </div>
      </div>

      <div className="dr-kpi-row">
        <div>
          <span className={`dr-kpi-main ${kpiClass}`.trim()}>{metric.primaryValue}</span>
          {metric.primaryUnit && <span className="dr-kpi-unit">{metric.primaryUnit}</span>}
        </div>
        <span className="dr-kpi-alt">{metric.secondaryText}</span>
      </div>

      <div className="dr-meta-list">
        <div className="dr-meta-line">
          <span>{item.quotaLabel}</span>
          <strong>{item.quotaValue}</strong>
        </div>
        <div className="dr-meta-line">
          <span>{item.staminaLabel}</span>
          <strong>{item.staminaValue}</strong>
        </div>
      </div>

      <div className="dr-card-tip">
        <span>{item.tip}</span>
        {item.recommendedWeekdays && item.recommendedWeekdays.length > 0 && (
          <div className="dr-calendar-jump-group">
            {item.recommendedWeekdays.map((weekday) => (
              <Button
                key={weekday}
                size="xs"
                variant="ghost"
                className="dr-calendar-link-btn"
                onClick={() => onJumpToWeekday(weekday)}
              >
                查看{weekdayShortLabel[weekday]}日历
              </Button>
            ))}
          </div>
        )}
      </div>
    </article>
  );
});

/** 渲染周常与限时/日常优先决策卡片区。@param props 目标、口径与日历联动回调。@returns 优先刷取面板。 */
export const DropRatePrioritySection = memo(function DropRatePrioritySection({
  goalId,
  metricMode,
  onJumpToWeekday,
}: DropRatePrioritySectionProps) {
  return (
    <section className="dr-panel" aria-label="周常与限时优先">
      <div className="dr-section-head">
        <div>
          <h2>周常与限时优先（一档 &amp; 二档上游）</h2>
          <p>先拿有限额的高性价比周常与活动，再把普通月活 300 作为持续积累主力。</p>
        </div>
      </div>

      <div className="dr-group-subhead">
        <div>01 四大周常优先（一档上游）</div>
        <span>分项合计 2,160–2,260 体 / 周</span>
      </div>
      <div className="dr-weekly-grid">
        {WEEKLY_PRIORITY_ITEMS.map((item) => (
          <PriorityDecisionCard
            key={item.id}
            item={item}
            matchState={getDropRateMatchState(item.id, goalId)}
            metricMode={metricMode}
            onJumpToWeekday={onJumpToWeekday}
          />
        ))}
      </div>

      <div className="dr-group-subhead">
        <div>02 限时活动与日常主力</div>
        <span>999 / 逢魔演武 / 自选 / 普通月活 300</span>
      </div>
      <div className="dr-activity-grid">
        {ACTIVITY_PRIORITY_ITEMS.map((item) => (
          <PriorityDecisionCard
            key={item.id}
            item={item}
            matchState={getDropRateMatchState(item.id, goalId)}
            metricMode={metricMode}
            onJumpToWeekday={onJumpToWeekday}
          />
        ))}
      </div>
    </section>
  );
});
