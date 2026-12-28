/** @file 式神槽位 3 层渐进计算属性表单：15 项指标与增伤口径、速暴与动态面板上下限、4 项过滤及 11 项额外属性。 */
import { memo, useMemo } from 'react';
import { DamageBonusFields, ExtraBonusPanel, StatBoundsEditor } from '@zaiji/game-assets';
import { ChoiceMenu } from '@zaiji/ui';
import type { ChoiceOption } from '@zaiji/ui';
import {
  SOUL_ALL_CONSTRAINT_METRICS,
  SOUL_COMPOSITE_METRICS,
  SOUL_PANEL_METRICS,
  getSoulMetricMeta,
  isSoulDamageBonusMetric,
} from '../../../shared/model/soul-metric-catalog';
import type { SoulBoundRule, SoulMetricKey } from '../../../shared/model/soul-metric-catalog';
import {
  applySlotCalculatorMetric,
  lineupBoundsToSoulRules,
  lineupExtraToPanelBonus,
  panelBonusToLineupExtra,
  resolveSlotCalculatorMetric,
  soulRulesToLineupBounds,
} from '../model/lineup-stat-adapter';
import { DEFAULT_KYOKOTSU_ORBS } from '../model/lineup-constants';
import type { ShikigamiSlotConfig } from '../model/lineup-types';
import { LineupQuickStatFields, LineupSoulFilterFlags } from './LineupQuickStatFields';

/** 面板与计算属性子表单入参。 */
interface LineupShikigamiStatFieldsProps {
  /** 当前式神槽位数据与更新回调。 */
  readonly slot: ShikigamiSlotConfig;
  readonly onChange: (updater: (prev: ShikigamiSlotConfig) => ShikigamiSlotConfig) => void;
}

/** 第 2 层动态面板上下限的可选指标（速度与暴击已在第 1 层常驻直出，避免重复行）。 */
const EXTENDED_BOUND_METRICS = SOUL_ALL_CONSTRAINT_METRICS.filter(
  (item) => item.key !== 'speed' && item.key !== 'crit',
);

/** 15 项计算优化指标分组下拉选项。 */
const CALCULATOR_METRIC_OPTIONS: readonly ChoiceOption<SoulMetricKey>[] = [
  ...SOUL_COMPOSITE_METRICS.map((item) => ({
    value: item.key,
    label: item.targetName,
    group: '输出与辅助指标',
  })),
  ...SOUL_PANEL_METRICS.map((item) => ({
    value: item.key,
    label: item.targetName,
    group: '单项面板极值',
  })),
];

/**
 * 渲染 3 层渐进式计算属性区块，适配 268–392px 右侧检查器并与御魂计算器共享公共组件。
 * @param props 槽位与更新回调。
 * @returns 完整面板目标、约束与额外属性区块。
 */
export const LineupShikigamiStatFields = memo(function LineupShikigamiStatFields({
  slot,
  onChange,
}: LineupShikigamiStatFieldsProps) {
  const { soul } = slot;
  const activeMetric = resolveSlotCalculatorMetric(soul);
  const activeMeta = getSoulMetricMeta(activeMetric);
  const supportsDamageBonus = isSoulDamageBonusMetric(activeMetric);

  const extendedRules = useMemo(
    () =>
      lineupBoundsToSoulRules(
        soul.bounds.filter((item) => item.stat !== 'speed' && item.stat !== 'crit'),
      ),
    [soul.bounds],
  );
  const panelBonus = useMemo(() => lineupExtraToPanelBonus(soul.extra), [soul.extra]);

  /** 合并第 2 层动态区间更新，保持第 1 层速暴约束不受覆盖。 */
  function handleExtendedBoundsChange(nextRules: SoulBoundRule[]): void {
    const converted = soulRulesToLineupBounds(nextRules);
    onChange((prev) => {
      const preserved = prev.soul.bounds.filter(
        (item) => item.stat === 'speed' || item.stat === 'crit',
      );
      return { ...prev, soul: { ...prev.soul, bounds: [...preserved, ...converted] } };
    });
  }

  return (
    <div className="lc-field-group">
      <div className="lc-field-group-title">
        <span>计算指标、面板约束与额外属性</span>
        <span className="lc-tag lc-tag--native">对齐计算器</span>
      </div>

      <div className="lc-field-label">
        <span>计算优化指标（15 项）</span>
        <ChoiceMenu<SoulMetricKey>
          size="sm"
          ariaLabel="计算优化指标"
          value={activeMetric}
          options={CALCULATOR_METRIC_OPTIONS}
          onChange={(metric) =>
            onChange((prev) => ({ ...prev, soul: applySlotCalculatorMetric(prev.soul, metric) }))
          }
        />
      </div>

      {activeMeta && <div className="lc-formula-bar">公式：{activeMeta.formula}</div>}

      {supportsDamageBonus && (
        <DamageBonusFields
          mode={soul.damageBonusMode ?? 'panel'}
          onModeChange={(damageBonusMode) =>
            onChange((prev) => ({ ...prev, soul: { ...prev.soul, damageBonusMode } }))
          }
          kyokotsuOrbs={soul.kyokotsuOrbs ?? DEFAULT_KYOKOTSU_ORBS}
          onKyokotsuOrbsChange={(kyokotsuOrbs) =>
            onChange((prev) => ({ ...prev, soul: { ...prev.soul, kyokotsuOrbs } }))
          }
          layout="compact"
        />
      )}

      <LineupQuickStatFields slot={slot} onChange={onChange} />

      <StatBoundsEditor
        rules={extendedRules}
        onChange={handleExtendedBoundsChange}
        availableMetrics={EXTENDED_BOUND_METRICS}
        layout="compact"
        helpText={null}
        addLabel="＋ 添加面板/指标限制"
      />

      <LineupSoulFilterFlags slot={slot} onChange={onChange} />

      <ExtraBonusPanel
        value={panelBonus}
        onChange={(next) =>
          onChange((prev) => ({
            ...prev,
            soul: { ...prev.soul, extra: panelBonusToLineupExtra(next) },
          }))
        }
        layout="compact"
      />
    </div>
  );
});
