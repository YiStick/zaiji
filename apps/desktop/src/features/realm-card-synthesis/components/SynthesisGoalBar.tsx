/** @file 直出的两级合成目标分段栏与一体化留用保护开关，跨两页签共用。 */
import { RealmCardIcon } from '@zaiji/game-assets';
import { Checkbox, SegmentedControl, type SegmentedOption } from '@zaiji/ui';
import { describeProtectionRule } from '../model/synthesis-preferences';
import type {
  SynthesisPreferences,
  SynthesisStrategy,
  SynthesisTarget,
} from '../model/synthesis-preferences';
import {
  SYNTHESIS_STRATEGY_HINTS,
  SYNTHESIS_STRATEGY_LABELS,
  SYNTHESIS_TARGET_LABELS,
} from './game-synthesis-labels';

/** 两级目标栏的受控输入。 */
interface SynthesisGoalBarProps {
  /** 当前角色的目标卡种、策略与副卡留用设置。 */
  readonly preferences: SynthesisPreferences;
  /** 变更后立即更新排单、模拟和游戏方案核对。 */
  readonly onChange: (preferences: SynthesisPreferences) => void;
}

/** 第一级目标选项：带原版图标的太鼓与斗鱼。 */
const TARGET_OPTIONS: readonly SegmentedOption<SynthesisTarget>[] = [
  {
    value: 'taiko',
    label: SYNTHESIS_TARGET_LABELS.taiko,
    icon: <RealmCardIcon name="太鼓" star={6} size="sm" />,
  },
  {
    value: 'fish',
    label: SYNTHESIS_TARGET_LABELS.fish,
    icon: <RealmCardIcon name="斗鱼" star={6} size="sm" />,
  },
];

/** 第二级策略选项：多数量（默认 4–6 星）与多 6 星。 */
const STRATEGY_OPTIONS: readonly SegmentedOption<SynthesisStrategy>[] = [
  {
    value: 'quantity',
    label: SYNTHESIS_STRATEGY_LABELS.quantity,
    hint: SYNTHESIS_STRATEGY_HINTS.quantity,
  },
  {
    value: 'six-star',
    label: SYNTHESIS_STRATEGY_LABELS['six-star'],
  },
];

/** 渲染直出目标控制栏。@param props 当前偏好和变更回调。@returns 紧凑单行分段控制与留用开关。 */
export function SynthesisGoalBar({ preferences, onChange }: SynthesisGoalBarProps) {
  /** protection 由模型动态计算，确保多数量与多 6 星下的留用门槛与算法一致。 */
  const protection = describeProtectionRule(preferences);
  const primaryName = preferences.target === 'taiko' ? '太鼓' : '斗鱼';
  const otherName = preferences.target === 'taiko' ? '斗鱼' : '太鼓';
  const primaryIconStar = preferences.strategy === 'six-star' ? 6 : 4;
  const otherIconStar = preferences.strategy === 'six-star' ? 6 : 5;

  return (
    <div className="synthesis-goal-bar" aria-label="合成目标与留用规则">
      <div className="synthesis-goal-controls">
        <div className="synthesis-goal-group">
          <span className="synthesis-goal-label">目标卡种</span>
          <SegmentedControl
            ariaLabel="目标卡种"
            value={preferences.target}
            options={TARGET_OPTIONS}
            onChange={(target) => {
              /** 切换主目标时恢复同时保留另一类高星卡，避免误消耗成品。 */
              onChange({ ...preferences, target, keepOther: true });
            }}
          />
        </div>
        <div className="synthesis-goal-group">
          <span className="synthesis-goal-label">合成策略</span>
          <SegmentedControl
            ariaLabel="合成策略"
            value={preferences.strategy}
            options={STRATEGY_OPTIONS}
            onChange={(strategy) => onChange({ ...preferences, strategy })}
          />
        </div>
      </div>
      <div className="synthesis-goal-protection" role="status" aria-live="polite">
        <span className="synthesis-keep-badge">
          <RealmCardIcon name={primaryName} star={primaryIconStar} size="sm" />
          <span>留用 {protection.primaryLabel}</span>
        </span>
        <Checkbox
          className="synthesis-keep-toggle"
          checked={preferences.keepOther}
          onChange={(keepOther) => onChange({ ...preferences, keepOther })}
          label={
            <>
              <RealmCardIcon name={otherName} star={otherIconStar} size="sm" />
              <span>
                {preferences.keepOther
                  ? `同时保留 ${protection.otherLabel}`
                  : `${protection.otherLabel}可作材料`}
              </span>
            </>
          }
        />
        {preferences.strategy === 'six-star' && (
          <span className="synthesis-goal-label">4 星释放冲 6</span>
        )}
      </div>
    </div>
  );
}
