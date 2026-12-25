/** @file 计算目标与口径卡片：对齐游戏内 15 项指标、对怪增伤口径，并支持底部挂载筛选开关与额外属性。 */
import { memo, useId, useMemo, type ReactNode } from 'react';
import { DamageBonusFields } from '@zaiji/game-assets';
import { Checkbox, ChoiceMenu } from '@zaiji/ui';
import { metrics } from '../model/config';
import type { DamageBonusMode, Metric } from '../model/search-types';
import { isDamageBonusMetric } from '../model/set-damage-bonus';

/** 按游戏内分组构建目标选项列表。 */
const TARGET_OPTIONS = [
  ...metrics
    .filter((item) => item.group === 'composite')
    .map((item) => ({
      value: item.key,
      label: item.targetName,
      group: '输出与辅助指标',
    })),
  ...metrics
    .filter((item) => item.group === 'panel')
    .map((item) => ({
      value: item.key,
      label: item.targetName,
      group: '单项面板极值',
    })),
];

/** 目标与增伤口径开关输入。 */
interface TargetSelectProps {
  /** 当前目标及更新操作。 */
  readonly metric: Metric;
  readonly setMetric: (value: Metric) => void;
  /** 开关仅在切换目标时应用主属性建议。 */
  readonly linked: boolean;
  readonly setLinked: (value: boolean) => void;
  /** 是否显示「切换目标联动主属性」开关（整队模式无自动覆盖时可隐藏）。 */
  readonly showLinkedToggle?: boolean;
  /** 可选伤害增伤口径与狂骨鬼火数。 */
  readonly damageBonusMode: DamageBonusMode;
  readonly setDamageBonusMode: (value: DamageBonusMode) => void;
  readonly kyokotsuOrbs: number;
  readonly setKyokotsuOrbs: (value: number) => void;
  /** 可选卡片编号前缀、标题与无障碍名称。 */
  readonly kicker?: string;
  readonly title?: string;
  readonly ariaLabel?: string;
  /** 可选底部扩展插槽（单式神放 4 项筛选开关 + 额外属性，整队放成员额外属性）。 */
  readonly footer?: ReactNode;
}

/**
 * 展示游戏内全部计算指标、计算公式、增伤口径及可选底部筛选/额外加成区域。
 * @param props 指标配置、联动开关、增伤口径与底部插槽。
 * @returns 第 1 列计算目标与筛选卡片。
 */
export const TargetSelect = memo(function TargetSelect({
  metric,
  setMetric,
  linked,
  setLinked,
  showLinkedToggle = true,
  damageBonusMode,
  setDamageBonusMode,
  kyokotsuOrbs,
  setKyokotsuOrbs,
  kicker = '02',
  title = '计算目标与口径',
  ariaLabel = '计算目标与口径',
  footer,
}: TargetSelectProps) {
  const selectId = useId();
  const activeDef = useMemo(() => metrics.find((item) => item.key === metric), [metric]);
  const supportsSetDamage = isDamageBonusMetric(metric);

  return (
    <section className="sc-card" aria-label={ariaLabel}>
      <div className="sc-card-head">
        <h2 className="sc-card-title">
          <span className="sc-card-kicker">{kicker}</span>
          {title}
        </h2>
      </div>
      <div className="sc-field">
        <label htmlFor={selectId}>计算目标</label>
        <ChoiceMenu
          id={selectId}
          size="sm"
          fullWidth
          ariaLabel="计算目标"
          value={metric}
          onChange={(val) => setMetric(val as Metric)}
          options={TARGET_OPTIONS}
        />
      </div>
      {activeDef && (
        <div className="sc-formula-bar">
          <strong>计算公式：</strong>
          {activeDef.formula}
        </div>
      )}
      {showLinkedToggle && (
        <div className="sc-target-toggle-row">
          <Checkbox
            className="sc-check-item"
            checked={linked}
            onChange={setLinked}
            label="切换目标联动主属性"
          />
        </div>
      )}
      {supportsSetDamage && (
        <DamageBonusFields
          mode={damageBonusMode}
          onModeChange={setDamageBonusMode}
          kyokotsuOrbs={kyokotsuOrbs}
          onKyokotsuOrbsChange={setKyokotsuOrbs}
          layout="standard"
        />
      )}
      {footer && <div className="sc-card-footer-slot">{footer}</div>}
    </section>
  );
});
