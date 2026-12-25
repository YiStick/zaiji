/** @file +15 满级整理 v2 筛选条：三档严重度带计数页签、1~6 号位胶囊、6 维下拉网格（含可搜索流派）与联合检索重置。 */
import { memo, useMemo } from 'react';
import { Button, ChoiceMenu, IconButton, Input, UiIcon } from '@zaiji/ui';
import {
  defaultRuleDiscardFilters,
  hasActiveRuleDiscardFilters,
  ruleFilterError,
} from '../model/rule-preset-filter';
import type { RuleDiscardFilters } from '../model/rule-preset-filter';
import {
  applyDiscardSelectFilter,
  DISCARD_POSITION_OPTIONS,
  DISCARD_SELECT_FIELDS,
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
  const hasActiveFilters = useMemo(() => hasActiveRuleDiscardFilters(value), [value]);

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

      <div className="discard-filters discard-filters--review">
        {DISCARD_SELECT_FIELDS.map((field) => (
          <div key={field.key} className="discard-filter-field">
            <span>{field.label}</span>
            <ChoiceMenu
              size="sm"
              fullWidth
              ariaLabel={field.label}
              value={value[field.key]}
              options={field.options}
              searchable={field.searchable}
              searchPlaceholder={field.searchPlaceholder}
              onChange={(next) => onChange(applyDiscardSelectFilter(value, field.key, next))}
            />
          </div>
        ))}
        <div className="discard-search-field">
          <span>搜索套装 / 主属性 / 式神</span>
          <div className="discard-search-row">
            <Input
              controlSize="sm"
              type="text"
              aria-label="搜索套装 / 主属性 / 式神"
              placeholder="搜套装、主属性、流派或式神…"
              value={value.query}
              leading={<UiIcon name="search" size="xs" />}
              trailing={
                value.query ? (
                  <IconButton
                    label="清空搜索关键词"
                    icon="close"
                    size="xs"
                    onClick={() => onChange({ ...value, query: '' })}
                  />
                ) : undefined
              }
              onKeyDown={(event) => {
                if (event.key === 'Escape' && value.query) {
                  event.stopPropagation();
                  onChange({ ...value, query: '' });
                }
              }}
              onChange={(event) => onChange({ ...value, query: event.target.value })}
            />
            {hasActiveFilters && (
              <Button
                size="sm"
                variant="secondary"
                className="discard-filter-reset"
                onClick={() => onChange({ ...defaultRuleDiscardFilters })}
              >
                重置筛选
              </Button>
            )}
          </div>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  );
});
