/** @file 御魂爆率与刷取建议主面板（版本 B）：5 档目标速配、口径切换、双栏决策与 7 节说明弹窗。 */
import { memo, useCallback, useMemo, useState } from 'react';
import { Badge, Button, FilterChip, UiIcon } from '@zaiji/ui';
import { DROP_RATE_ATTRIBUTION } from '../data/soul-drop-guide';
import { DROP_RATE_GOAL_PRESETS } from '../data/soul-drop-priority';
import type { CalendarWeekday } from '../model/calendar-week';
import { getDropRateGoalPreset } from '../model/drop-rate-calc';
import type { DropRateGoalId, DropRateMetricMode } from '../model/drop-rate-types';
import '../styles/drop-rate-goal-bar.css';
import '../styles/drop-rate-layout.css';
import { DropRateDungeonCompare } from './DropRateDungeonCompare';
import { DropRateGuideDialog } from './DropRateGuideDialog';
import { DropRatePrioritySection } from './DropRatePrioritySection';
import { DropRateSidebar } from './DropRateSidebar';

/** 爆率与刷取建议面板的输入参数。 */
interface DropRateTabPanelProps {
  /** 从永生之海卡片一键跳回每日御魂日历并选中指定星期。 */
  readonly onJumpToWeekday: (weekday: CalendarWeekday) => void;
}

/** 渲染版本 B 爆率与刷取建议工作区。@param props 日历联动回调。@returns 爆率决策面板。 */
export const DropRateTabPanel = memo(function DropRateTabPanel({
  onJumpToWeekday,
}: DropRateTabPanelProps) {
  /** goalId 控制 5 档目标速配高亮，metricMode 切换每百体产出与单六星体耗，guideOpen 控制说明弹窗。 */
  const [goalId, setGoalId] = useState<DropRateGoalId>('all');
  const [metricMode, setMetricMode] = useState<DropRateMetricMode>('per100');
  const [guideOpen, setGuideOpen] = useState(false);

  /** activeGoal 按 goalId 缓存当前策略文案与右侧标签，避免口径或弹窗切换时重复查找。 */
  const activeGoal = useMemo(() => getDropRateGoalPreset(goalId), [goalId]);

  /** openGuide 与 closeGuide 保持引用稳定，确保侧栏与弹窗在目标/口径切换时不触发无效重渲染。 */
  const openGuide = useCallback(() => setGuideOpen(true), []);
  const closeGuide = useCallback(() => setGuideOpen(false), []);

  return (
    <div className="dr-root">
      <section className="dr-goal-panel" aria-label="玩家目标速配与口径切换">
        <div className="dr-toolbar">
          <div className="dr-goal-label">本周目标速配（点选自动高亮推荐项目）</div>
          <div className="dr-toolbar-actions">
            <div className="dr-metric-switch" role="group" aria-label="指标单位切换">
              <Button
                size="xs"
                variant="ghost"
                className="dr-metric-btn"
                active={metricMode === 'per100'}
                onClick={() => setMetricMode('per100')}
              >
                六星 / 100 体
              </Button>
              <Button
                size="xs"
                variant="ghost"
                className="dr-metric-btn"
                active={metricMode === 'staminaPerSix'}
                onClick={() => setMetricMode('staminaPerSix')}
              >
                体力 / 1 个六星
              </Button>
            </div>
            <Button
              size="sm"
              variant="secondary"
              leadingIcon={<UiIcon name="book-open" size="xs" />}
              onClick={openGuide}
            >
              完整口径说明
            </Button>
          </div>
        </div>

        <div className="dr-goal-pills" role="group" aria-label="目标速配筛选">
          {DROP_RATE_GOAL_PRESETS.map((preset) => (
            <FilterChip
              key={preset.id}
              active={goalId === preset.id}
              onToggle={() => setGoalId(preset.id)}
            >
              {preset.label}
            </FilterChip>
          ))}
        </div>

        <div className="dr-goal-strategy-banner" role="status">
          <div>
            <strong>{activeGoal.summaryLead}</strong>
            {activeGoal.summaryBody}
          </div>
          <Badge tone="brand">{activeGoal.tag}</Badge>
        </div>
      </section>

      <div className="dr-workspace-grid">
        <div className="dr-main-column">
          <DropRatePrioritySection
            goalId={goalId}
            metricMode={metricMode}
            onJumpToWeekday={onJumpToWeekday}
          />
          <DropRateDungeonCompare goalId={goalId} metricMode={metricMode} />
          <footer className="dr-footnote">{DROP_RATE_ATTRIBUTION.footnote}</footer>
        </div>

        <DropRateSidebar onOpenGuide={openGuide} />
      </div>

      {guideOpen && <DropRateGuideDialog onClose={closeGuide} />}
    </div>
  );
});
