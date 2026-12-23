/** @file +15 满级整理 v2 筛选条：三档独立严重度带计数页签、1~6 号位胶囊、初始底子、有效强化与联合搜索。 */
import { memo, useMemo } from 'react';
import { Button, ChoiceMenu, Input } from '@zaiji/ui';
import { ruleFilterError } from '../model/rule-preset-filter';
import type { RuleDiscardFilters } from '../model/rule-preset-filter';
import type { SoulArchetypeCode } from '../model/rule-preset-types';
import {
  ARCHETYPE_FILTER_OPTIONS,
  DISCARD_POSITION_OPTIONS,
  DISCARD_SORT_OPTIONS,
  EFFECTIVE_UPGRADES_OPTIONS,
  INITIAL_LEGS_OPTIONS,
  INNATE_STAT_OPTIONS,
  MAIN_ATTR_OPTIONS,
} from './discard-filter-options';

/** 候选三档严重度实时统计计数。 */
export interface CandidateCounts {
  readonly total: number;
  readonly strong: number;
  readonly moderate: number;
  readonly redundancy: number;
}

/** DiscardFilters 的输入与回调契约。 */
interface DiscardFiltersProps {
  readonly value: RuleDiscardFilters;
  readonly counts: CandidateCounts;
  readonly onChange: (next: RuleDiscardFilters) => void;
}

/**
 * 渲染 v2 满级整理多维度筛选条，经 React.memo 隔离，单卡勾选不会触发筛选条重渲染。
 * @param props 当前筛选值、候选三档计数与稳定更新回调。
 * @returns 筛选控件区。
 */
export const DiscardFilters = memo(function DiscardFilters({
  value,
  counts,
  onChange,
}: DiscardFiltersProps) {
  const error = useMemo(() => ruleFilterError(value), [value]);

  const severityTabs = useMemo(
    () =>
      [
        { key: '', label: '全部候选', count: counts.total, tone: '' },
        { key: 'strong', label: '强烈建议弃置', count: counts.strong, tone: ' rule-chip--danger' },
        {
          key: 'moderate',
          label: '一般建议弃置',
          count: counts.moderate,
          tone: ' rule-chip--amber',
        },
        {
          key: 'redundancy',
          label: '轻度建议弃置（同款冗余）',
          count: counts.redundancy,
          tone: ' rule-chip--mild',
        },
      ] as const,
    [counts.total, counts.strong, counts.moderate, counts.redundancy],
  );

  return (
    <div className="discard-filter-stack" aria-label="满级御魂筛选">
      <div className="discard-filter-top">
        <div className="rule-chip-row" role="group" aria-label="按弃置严重度筛选">
          {severityTabs.map((opt) => (
            <Button
              key={opt.key || 'all'}
              size="xs"
              variant="ghost"
              className={`rule-chip${opt.tone}${value.severity === opt.key ? ' active' : ''}`}
              active={value.severity === opt.key}
              onClick={() => onChange({ ...value, severity: opt.key })}
            >
              {opt.label} <span className="discard-tab-count">{opt.count}</span>
            </Button>
          ))}
        </div>

        <div className="rule-chip-row" role="group" aria-label="按号位筛选">
          {DISCARD_POSITION_OPTIONS.map((pos) => (
            <Button
              key={pos || 'all'}
              size="xs"
              variant="ghost"
              className={`rule-chip${value.position === pos ? ' active' : ''}`}
              active={value.position === pos}
              onClick={() => onChange({ ...value, position: pos })}
            >
              {pos ? `${pos}号位` : '全部号位'}
            </Button>
          ))}
        </div>
      </div>

      <div className="discard-filters">
        <div className="discard-filter-field">
          <span>初始底子</span>
          <ChoiceMenu
            size="sm"
            ariaLabel="初始底子"
            value={value.initialLegs}
            options={INITIAL_LEGS_OPTIONS}
            onChange={(next) =>
              onChange({ ...value, initialLegs: next as RuleDiscardFilters['initialLegs'] })
            }
          />
        </div>
        <div className="discard-filter-field">
          <span>有效强化</span>
          <ChoiceMenu
            size="sm"
            ariaLabel="有效强化"
            value={value.effectiveUpgrades}
            options={EFFECTIVE_UPGRADES_OPTIONS}
            onChange={(next) =>
              onChange({
                ...value,
                effectiveUpgrades: next as RuleDiscardFilters['effectiveUpgrades'],
              })
            }
          />
        </div>
        <div className="discard-filter-field">
          <span>主属性</span>
          <ChoiceMenu
            size="sm"
            ariaLabel="主属性"
            value={value.mainAttr}
            options={MAIN_ATTR_OPTIONS}
            onChange={(mainAttr) => onChange({ ...value, mainAttr })}
          />
        </div>
        <div className="discard-filter-field">
          <span>首领固有</span>
          <ChoiceMenu
            size="sm"
            ariaLabel="首领固有"
            value={value.innateStat}
            options={INNATE_STAT_OPTIONS}
            onChange={(innateStat) => onChange({ ...value, innateStat })}
          />
        </div>
        <div className="discard-filter-field">
          <span>式神流派</span>
          <ChoiceMenu
            size="sm"
            ariaLabel="式神流派"
            value={value.archetype}
            options={ARCHETYPE_FILTER_OPTIONS}
            onChange={(next) => onChange({ ...value, archetype: next as '' | SoulArchetypeCode })}
          />
        </div>
        <div className="discard-filter-field">
          <span>排序方式</span>
          <ChoiceMenu
            size="sm"
            ariaLabel="排序方式"
            value={value.sort}
            options={DISCARD_SORT_OPTIONS}
            onChange={(next) => onChange({ ...value, sort: next as RuleDiscardFilters['sort'] })}
          />
        </div>
        <div className="discard-search-field">
          <span>搜索套装 / 主属性 / 式神</span>
          <Input
            controlSize="sm"
            type="search"
            aria-label="搜索套装 / 主属性 / 式神"
            placeholder="搜套装、主属性、流派或式神…"
            value={value.query}
            onChange={(event) => onChange({ ...value, query: event.target.value })}
          />
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  );
});
