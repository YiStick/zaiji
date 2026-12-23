/** @file 左侧卡片 04：属性上下限区间、四项游戏标准筛选开关与可折叠额外属性。 */
import { memo } from 'react';
import { Checkbox } from '@zaiji/ui';
import { constraintError } from '../model/constraint-validation';
import type { PanelBonus } from '../model/panel';
import type { Constraint } from '../model/search-types';
import { ExtraInputs } from './ExtraInputs';
import { TargetInputs } from './TargetInputs';

/** 属性限制、额外加成与游戏过滤开关契约。 */
interface AdvancedCardProps {
  /** 属性范围及更新动作。 */
  readonly rules: Constraint[];
  readonly setRules: (value: Constraint[]) => void;
  /** 额外加成及更新动作。 */
  readonly extra: PanelBonus;
  readonly setExtra: (value: PanelBonus) => void;
  /** 游戏内四项标准筛选开关。 */
  readonly sixStarOnly: boolean;
  readonly setSixStarOnly: (value: boolean) => void;
  readonly maxLevel: boolean;
  readonly setMaxLevel: (value: boolean) => void;
  readonly unequippedOnly: boolean;
  readonly setUnequippedOnly: (value: boolean) => void;
  readonly excludePresets: boolean;
  readonly setExcludePresets: (value: boolean) => void;
  /** 开启排除预设占用时已识别的占用件数。 */
  readonly occupiedCount: number;
}

/** 展示属性区间、游戏过滤开关与额外加成。 */
export const AdvancedCard = memo(function AdvancedCard({
  rules,
  setRules,
  extra,
  setExtra,
  sixStarOnly,
  setSixStarOnly,
  maxLevel,
  setMaxLevel,
  unequippedOnly,
  setUnequippedOnly,
  excludePresets,
  setExcludePresets,
  occupiedCount,
}: AdvancedCardProps) {
  const problem = constraintError(rules);

  return (
    <section className="sc-card" aria-label="属性限制与额外加成">
      <div className="sc-card-head">
        <h2 className="sc-card-title">
          <span className="sc-card-kicker">04</span>属性区间与游戏筛选
        </h2>
      </div>
      <TargetInputs rules={rules} setRules={setRules} />
      {problem && (
        <p className="notice error" role="alert">
          {problem}
        </p>
      )}
      <div className="sc-check-grid" role="group" aria-label="游戏标准筛选开关">
        <Checkbox
          className="sc-check-item"
          checked={sixStarOnly}
          onChange={setSixStarOnly}
          label="仅六星"
        />
        <Checkbox
          className="sc-check-item"
          checked={maxLevel}
          onChange={setMaxLevel}
          label="仅强化 +15"
        />
        <Checkbox
          className="sc-check-item"
          checked={unequippedOnly}
          onChange={setUnequippedOnly}
          label="仅未装备"
        />
        <Checkbox
          className="sc-check-item"
          checked={excludePresets}
          onChange={setExcludePresets}
          label={`排除预设占用${excludePresets && occupiedCount > 0 ? ` (${occupiedCount})` : ''}`}
        />
      </div>
      <ExtraInputs value={extra} onChange={setExtra} />
    </section>
  );
});
