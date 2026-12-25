/** @file 第 3 列卡片 04：承载动态属性上下限区间、实时校验与游戏一致的折叠式额外属性加成。 */
import { memo } from 'react';
import { constraintError } from '../model/constraint-validation';
import type { PanelBonus } from '../model/panel';
import type { Constraint } from '../model/search-types';
import { ExtraInputs } from './ExtraInputs';
import { TargetInputs } from './TargetInputs';

/** 属性上下限与额外属性卡片契约。 */
interface AdvancedCardProps {
  /** 属性范围及更新动作。 */
  readonly rules: Constraint[];
  readonly setRules: (value: Constraint[]) => void;
  /** 可选 11 项额外属性加成及更新动作（置于卡片底部，与游戏内交互位置一致）。 */
  readonly extra?: PanelBonus;
  readonly setExtra?: (value: PanelBonus) => void;
  /** 可选卡片编号前缀、标题与无障碍名称。 */
  readonly kicker?: string;
  readonly title?: string;
  readonly ariaLabel?: string;
}

/** 展示属性上下限区间编辑器、校验提示与可选折叠式额外属性面板。 */
export const AdvancedCard = memo(function AdvancedCard({
  rules,
  setRules,
  extra,
  setExtra,
  kicker = '04',
  title = '属性区间与额外属性',
  ariaLabel = '属性区间与额外属性',
}: AdvancedCardProps) {
  const problem = constraintError(rules);

  return (
    <section className="sc-card" aria-label={ariaLabel}>
      <div className="sc-card-head">
        <h2 className="sc-card-title">
          <span className="sc-card-kicker">{kicker}</span>
          {title}
        </h2>
      </div>
      <TargetInputs rules={rules} setRules={setRules} />
      {problem && (
        <p className="notice error" role="alert">
          {problem}
        </p>
      )}
      {extra && setExtra && (
        <div className="sc-card-footer-slot">
          <ExtraInputs value={extra} onChange={setExtra} />
        </div>
      )}
    </section>
  );
});
