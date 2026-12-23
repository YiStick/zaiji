/** @file 左侧卡片 02：对齐阴阳师游戏内 15 项计算指标并复用共享对怪增伤口径控件。 */
import { memo, useId, useMemo } from 'react';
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
  /** 可选伤害增伤口径与狂骨鬼火数。 */
  readonly damageBonusMode: DamageBonusMode;
  readonly setDamageBonusMode: (value: DamageBonusMode) => void;
  readonly kyokotsuOrbs: number;
  readonly setKyokotsuOrbs: (value: number) => void;
  /** 可选卡片编号前缀（默认 02，整队模式中按顺序递增）。 */
  readonly kicker?: string;
}

/**
 * 展示游戏内全部计算指标、计算公式与套装增伤口径切换。
 * @param props 当前指标、主属性联动开关、增伤口径及狂骨鬼火配置。
 * @returns 计算目标与口径卡片。
 */
export const TargetSelect = memo(function TargetSelect({
  metric,
  setMetric,
  linked,
  setLinked,
  damageBonusMode,
  setDamageBonusMode,
  kyokotsuOrbs,
  setKyokotsuOrbs,
  kicker = '02',
}: TargetSelectProps) {
  const selectId = useId();
  const activeDef = useMemo(() => metrics.find((item) => item.key === metric), [metric]);
  const supportsSetDamage = isDamageBonusMetric(metric);

  return (
    <section className="sc-card" aria-label="计算目标与口径">
      <div className="sc-card-head">
        <h2 className="sc-card-title">
          <span className="sc-card-kicker">{kicker}</span>计算目标与口径
        </h2>
      </div>
      <div className="sc-field">
        <label htmlFor={selectId}>计算目标</label>
        <ChoiceMenu
          id={selectId}
          size="sm"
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
      <div className="sc-check-grid">
        <Checkbox
          className="sc-check-item"
          checked={linked}
          onChange={setLinked}
          label="切换目标联动主属性"
        />
      </div>
      {supportsSetDamage && (
        <DamageBonusFields
          mode={damageBonusMode}
          onModeChange={setDamageBonusMode}
          kyokotsuOrbs={kyokotsuOrbs}
          onKyokotsuOrbsChange={setKyokotsuOrbs}
          layout="standard"
        />
      )}
    </section>
  );
});
