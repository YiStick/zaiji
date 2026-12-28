/** @file 右上核心判定参数卡：横排 5 项核心参数（腿数门槛、强弃线、优秀线、同款冗余、极速保护）与助势开关。 */
import { Checkbox, ChoiceMenu, Input, NumberInput, type ChoiceOption } from '@zaiji/ui';
import type {
  LegRetentionMode,
  SoulExtremeProtection,
  SoulRulePreset,
  SoulUpgradePolicy,
} from '../model/rule-preset-types';
import '../styles/rule-policy-bar.css';

/** 初始腿数门槛快捷档位值。 */
type LegPresetKey = 'strict-4' | 'balanced-3full' | 'relaxed-3';

/** 初始腿数门槛下拉选项。 */
const LEG_PRESET_OPTIONS: readonly ChoiceOption<LegPresetKey>[] = [
  { value: 'strict-4', label: '仅满4腿（非瘸腿）' },
  { value: 'balanced-3full', label: '满4腿 + 3腿全中' },
  { value: 'relaxed-3', label: '兼顾3腿（2腿全中留）' },
];

/** 将策略的 2/3 腿组合映射为直观快捷选项。@param allow2 2腿策略。@param allow3 3腿策略。@returns 快捷键值。 */
function resolveLegPreset(allow2: LegRetentionMode, allow3: LegRetentionMode): LegPresetKey {
  if (allow2 === 'never' && allow3 === 'never') return 'strict-4';
  if (allow2 === 'never' && allow3 === 'full-only') return 'balanced-3full';
  return 'relaxed-3';
}

/**
 * 双向钳制强化保留线与优秀线，确保 `0 <= minKeepUpgrades <= excellentUpgrades <= 5` 且 `excellentUpgrades >= 1`。
 * @param current 当前升级策略。
 * @param patch 局部参数更新。
 * @returns 满足 Schema 不变量的升级策略。
 */
export function clampUpgradePolicyPatch(
  current: SoulUpgradePolicy,
  patch: Partial<SoulUpgradePolicy>,
): SoulUpgradePolicy {
  const merged: SoulUpgradePolicy = { ...current, ...patch };
  let minKeep = Math.max(0, Math.min(5, Math.round(merged.minKeepUpgrades)));
  let excellent = Math.max(1, Math.min(5, Math.round(merged.excellentUpgrades)));
  if (patch.minKeepUpgrades !== undefined && patch.excellentUpgrades === undefined) {
    excellent = Math.max(Math.max(1, minKeep), excellent);
  } else if (patch.excellentUpgrades !== undefined && patch.minKeepUpgrades === undefined) {
    minKeep = Math.min(minKeep, excellent);
  } else {
    excellent = Math.max(Math.max(1, minKeep), excellent);
  }
  return { ...merged, minKeepUpgrades: minKeep, excellentUpgrades: excellent };
}

/** RulePolicyPanel 的输入与更新契约。 */
interface RulePolicyPanelProps {
  readonly draft: SoulRulePreset;
  readonly disabled: boolean;
  readonly onChange: (next: SoulRulePreset) => void;
}

/**
 * 渲染当前档位的 5 项核心判定参数横排条与极速/助势保护开关，彻底告别混淆评分档。
 * @param props 方案草稿、禁用态与更新回调。
 * @returns 核心判定参数面板。
 */
export function RulePolicyPanel({ draft, disabled, onChange }: RulePolicyPanelProps) {
  const { upgradePolicy, extremeProtection } = draft;
  const legPreset = resolveLegPreset(upgradePolicy.allow2Legs, upgradePolicy.allow3Legs);

  /** 更新强化与冗余策略字段（自动双向钳制强弃线与优秀线）。@param patch 局部字段更新。@returns 无返回值。 */
  const patchPolicy = (patch: Partial<SoulUpgradePolicy>): void =>
    onChange({ ...draft, upgradePolicy: clampUpgradePolicyPatch(upgradePolicy, patch) });

  /** 更新极速与头尾独立保护字段。@param patch 局部字段更新。@returns 无返回值。 */
  const patchExtreme = (patch: Partial<SoulExtremeProtection>): void =>
    onChange({ ...draft, extremeProtection: { ...extremeProtection, ...patch } });

  /** 切换初始腿数门槛档位。@param key 快捷档位键。@returns 无返回值。 */
  function changeLegPreset(key: LegPresetKey): void {
    patchPolicy(
      key === 'strict-4'
        ? { allow2Legs: 'never', allow3Legs: 'never' }
        : key === 'balanced-3full'
          ? { allow2Legs: 'never', allow3Legs: 'full-only' }
          : { allow2Legs: 'full-only', allow3Legs: 'normal' },
    );
  }

  return (
    <section className="discard-panel rule-policy-panel" aria-label="核心判定参数">
      <div className="rule-policy-header">
        <h3 className="section-title">{draft.name} · 核心判定参数</h3>
        {!draft.builtin && (
          <Input
            controlSize="sm"
            type="text"
            className="rule-name-inline"
            aria-label="方案名称"
            disabled={disabled}
            value={draft.name}
            onChange={(event) => onChange({ ...draft, name: event.target.value })}
          />
        )}
      </div>

      <div className="rule-param-strip">
        <div className="rule-param-pill">
          <span>初始腿数门槛</span>
          <ChoiceMenu<LegPresetKey>
            size="sm"
            fullWidth
            ariaLabel="初始腿数门槛"
            disabled={disabled}
            value={legPreset}
            options={LEG_PRESET_OPTIONS}
            onChange={changeLegPreset}
          />
        </div>

        <div className="rule-param-pill">
          <span>强弃线（命中 &lt; N 次）</span>
          <NumberInput
            size="sm"
            ariaLabel="强弃线强化命中次数"
            min={1}
            max={5}
            precision={0}
            disabled={disabled}
            value={upgradePolicy.minKeepUpgrades}
            onChange={(next) => patchPolicy({ minKeepUpgrades: next ?? 3 })}
          />
        </div>

        <div className="rule-param-pill">
          <span>优秀线（命中 ≥ N 次）</span>
          <NumberInput
            size="sm"
            ariaLabel="优秀线强化命中次数"
            min={2}
            max={5}
            precision={0}
            disabled={disabled}
            value={upgradePolicy.excellentUpgrades}
            onChange={(next) => patchPolicy({ excellentUpgrades: next ?? 4 })}
          />
        </div>

        <div className="rule-param-pill">
          <span>同款冗余（已有 ≥ N 个优秀件）</span>
          <NumberInput
            size="sm"
            ariaLabel="同款冗余优秀件阈值"
            min={1}
            max={20}
            precision={0}
            disabled={disabled}
            value={upgradePolicy.redundancyCount}
            onChange={(next) => patchPolicy({ redundancyCount: next ?? 3 })}
          />
        </div>

        <div className="rule-param-pill">
          <span>极速独立保护（≥ 副速）</span>
          <NumberInput
            size="sm"
            ariaLabel="极速独立保护阈值"
            step={0.5}
            precision={1}
            min={10}
            max={18}
            disabled={disabled}
            value={extremeProtection.minSpeed}
            onChange={(next) => patchExtreme({ minSpeed: next ?? 15.5 })}
          />
        </div>
      </div>

      <div className="rule-policy-toggles">
        <Checkbox
          className="discard-check"
          checked={extremeProtection.true17Speed}
          disabled={disabled}
          onChange={(true17Speed) => patchExtreme({ true17Speed })}
          label="独立保护真 17 速（≥17）"
        />
        <Checkbox
          className="discard-check"
          checked={extremeProtection.protectHeadTail}
          disabled={disabled}
          onChange={(protectHeadTail) => patchExtreme({ protectHeadTail })}
          label="独立保护 2 号速头 / 4 号命抗尾"
        />
        <Checkbox
          className="discard-check"
          checked={!upgradePolicy.includeAssist}
          disabled={disabled}
          onChange={(checked) => patchPolicy({ includeAssist: !checked })}
          label="助势御魂默认 P0 独立保护"
        />
      </div>
    </section>
  );
}
