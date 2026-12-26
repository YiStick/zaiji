/** @file 规则组内的号位×主属性矩阵、首领固有属性芯片与四类副属性芯片选择器。 */
import { Button } from '@zaiji/ui';
import {
  SOUL_ATTR_LABELS,
  SOUL_EFFECTIVE_ATTR_OPTIONS,
  SOUL_INNATE_STAT_OPTIONS,
  SOUL_SLOT_MAIN_OPTIONS,
  type SlotMainPair,
  type SoulRuleGroup,
} from '../model/rule-preset-types';

/** RuleGroupConditions 的输入与变更契约。 */
interface RuleGroupConditionsProps {
  readonly group: SoulRuleGroup;
  readonly disabled: boolean;
  readonly onChange: (next: SoulRuleGroup) => void;
}

/** 切换字符串数组中的单项元素。@param list 原数组。@param item 目标项。@returns 新数组。 */
function toggleString(list: readonly string[], item: string): string[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

/**
 * 渲染号位×主属性配对矩阵、6 种首领固有属性芯片，以及核心/一般/必含/雷区副属性芯片。
 * @param props 当前规则组、禁用态与更新回调。
 * @returns 条件配置矩阵。
 */
export function RuleGroupConditions({ group, disabled, onChange }: RuleGroupConditionsProps) {
  /** 判断指定号位主属性是否已选中。@param slot 位置。@param main 主属性键。@returns 是否选中。 */
  function hasPair(slot: number, main: string): boolean {
    return group.slotMainPairs.some((pair) => pair.slot === slot && pair.main === main);
  }

  /** 切换号位×主属性配对。@param slot 位置。@param main 主属性键。@returns 无返回值。 */
  function togglePair(slot: number, main: string): void {
    const next: SlotMainPair[] = hasPair(slot, main)
      ? group.slotMainPairs.filter((pair) => !(pair.slot === slot && pair.main === main))
      : [...group.slotMainPairs, { slot, main }];
    onChange({ ...group, slotMainPairs: next });
  }

  /** 渲染一组 8 项副属性多选芯片。@param label 组标题。@param field 字段键。@param danger 是否危险样式。@returns 芯片组。 */
  function renderSubstatRow(
    label: string,
    field: 'coreSubstats' | 'generalSubstats' | 'requiredAllSubstats' | 'forbiddenSubstats',
    danger = false,
  ) {
    return (
      <div>
        <p className="discard-meta">{label}</p>
        <div className="rule-chip-row" role="group" aria-label={label}>
          {SOUL_EFFECTIVE_ATTR_OPTIONS.map((attr) => {
            const active = group[field].includes(attr.key);
            return (
              <Button
                key={attr.key}
                size="xs"
                variant="ghost"
                className={`rule-chip${danger ? ' rule-chip--danger' : ''}${active ? ' active' : ''}`}
                active={active}
                disabled={disabled}
                onClick={() =>
                  onChange({ ...group, [field]: toggleString(group[field], attr.key) })
                }
              >
                {attr.label}
              </Button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <>
      <div>
        <p className="discard-meta">
          1~6 号位 × 主属性配对（留空表示不限；点击芯片按号位精确勾选）
        </p>
        <div className="rule-slot-matrix">
          {[1, 2, 3, 4, 5, 6].map((slot) => (
            <div key={slot} className="rule-slot-box">
              <strong className="discard-meta">{slot} 号位</strong>
              <div className="rule-chip-row">
                {(SOUL_SLOT_MAIN_OPTIONS[slot] ?? []).map((main) => {
                  const active = hasPair(slot, main);
                  return (
                    <Button
                      key={`${slot}-${main}`}
                      size="xs"
                      variant="ghost"
                      className={`rule-chip${active ? ' active' : ''}`}
                      active={active}
                      disabled={disabled}
                      onClick={() => togglePair(slot, main)}
                    >
                      {SOUL_ATTR_LABELS[main] ?? main}
                    </Button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div>
        <p className="discard-meta">首领御魂固有属性（留空表示不限固有属性）</p>
        <div className="rule-chip-row" role="group" aria-label="首领固有属性">
          {SOUL_INNATE_STAT_OPTIONS.map((opt) => {
            const active = group.innateStats.includes(opt.key);
            return (
              <Button
                key={opt.key}
                size="xs"
                variant="ghost"
                className={`rule-chip${active ? ' active' : ''}`}
                active={active}
                disabled={disabled}
                onClick={() =>
                  onChange({ ...group, innateStats: toggleString(group.innateStats, opt.key) })
                }
              >
                {opt.label}
              </Button>
            );
          })}
        </div>
      </div>

      {renderSubstatRow('核心有效副属性（2 腿全中核心校验以此为准）', 'coreSubstats')}
      {renderSubstatRow(
        '一般有效副属性（共同计入有效强化；默认始终将速度计为有效）',
        'generalSubstats',
      )}
      {renderSubstatRow('必含副属性组合（须同时具备才算达标）', 'requiredAllSubstats')}
      {renderSubstatRow('雷区副属性（命中强化将阻止本组保留）', 'forbiddenSubstats', true)}
    </>
  );
}
