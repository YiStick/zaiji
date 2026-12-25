/** @file +15 满级整理 v2 筛选条：号位胶囊与批操作同行、6 维下拉等宽网格（含可搜索流派）与联合检索重置。 */
import { memo, useMemo, type ReactNode } from 'react';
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

/** 候选三档严重度实时统计计数（供报告状态 Hook 与交互式 KPI 条共享）。 */
export interface CandidateCounts {
  readonly total: number;
  readonly strong: number;
  readonly moderate: number;
  readonly redundancy: number;
}

/** DiscardFilters 的输入与回调契约。 */
interface DiscardFiltersProps {
  readonly value: RuleDiscardFilters;
  readonly onChange: (next: RuleDiscardFilters) => void;
  /** 可选右侧批量复核与计数操作槽位，与号位胶囊合并同行以压缩顶部高度。 */
  readonly batchActions?: ReactNode;
}

/**
 * 渲染 v2 满级整理多维度筛选条，经 React.memo 隔离，单卡勾选仅更新批操作槽位或保持稳定。
 * @param props 当前筛选值、右侧批操作槽位与稳定更新回调。
 * @returns 筛选控件区。
 */
export const DiscardFilters = memo(function DiscardFilters({
  value,
  onChange,
  batchActions,
}: DiscardFiltersProps) {
  const error = useMemo(() => ruleFilterError(value), [value]);
  const hasActiveFilters = useMemo(() => hasActiveRuleDiscardFilters(value), [value]);

  return (
    <div className="discard-filter-stack" aria-label="满级御魂筛选">
      <div className="discard-filter-top">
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
        {batchActions}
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
