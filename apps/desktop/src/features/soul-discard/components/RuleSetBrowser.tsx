/** @file 「按御魂套装」默认视图：9 分类页签 + 78 套圆形图标速选 + 当前套装 2 列式神流派卡片网格。 */
import { useMemo, useState } from 'react';
import { Button } from '@zaiji/ui';
import { AssetImage } from '../../../shared/components/AssetImage';
import type { SoulRuleGroup, SoulSetOption } from '../model/rule-preset-types';
import { RuleFlowCard } from './RuleFlowCard';
import {
  ALL_SOUL_SETS,
  matchesRuleSearch,
  SET_CATEGORY_TABS,
  SOUL_SET_BY_NAME,
  type SetCategoryTabKey,
} from './rule-ui-format';

/** RuleSetBrowser 的输入与回调契约。 */
interface RuleSetBrowserProps {
  readonly groups: readonly SoulRuleGroup[];
  readonly searchQuery: string;
  readonly selectedSet: string;
  readonly disabled: boolean;
  readonly onSelectSet: (setName: string) => void;
  readonly onToggleGroup: (groupId: string, enabled: boolean) => void;
  readonly onEditGroup: (groupId: string) => void;
  readonly onAddGroupForSet: (setName: string) => void;
}

/**
 * 渲染「按御魂套装（78 套）」单选浏览区与当前选中套装的 2 列紧凑流派卡片网格。
 * @param props 规则组列表、搜索词、当前选中套装及编辑回调。
 * @returns 按套装浏览视图。
 */
export function RuleSetBrowser({
  groups,
  searchQuery,
  selectedSet,
  disabled,
  onSelectSet,
  onToggleGroup,
  onEditGroup,
  onAddGroupForSet,
}: RuleSetBrowserProps) {
  const [category, setCategory] = useState<SetCategoryTabKey>('all');
  const keyword = searchQuery.trim().toLowerCase();

  /** 预先按套装名建索引，支持瞬间切换 78 套无卡顿。 */
  const groupsBySet = useMemo(() => {
    const map = new Map<string, SoulRuleGroup[]>();
    for (const group of groups) {
      for (const name of group.setNames) {
        const list = map.get(name) ?? [];
        list.push(group);
        map.set(name, list);
      }
    }
    return map;
  }, [groups]);

  const visibleSets = useMemo<readonly SoulSetOption[]>(() => {
    const tab = SET_CATEGORY_TABS.find((item) => item.key === category);
    return ALL_SOUL_SETS.filter((set) => {
      if (tab && tab.directions.length > 0 && !tab.directions.includes(set.direction)) {
        return false;
      }
      if (!keyword) return true;
      if (set.name.toLowerCase().includes(keyword)) return true;
      return (groupsBySet.get(set.name) ?? []).some((group) => matchesRuleSearch(group, keyword));
    });
  }, [category, keyword, groupsBySet]);

  const activeSetName = visibleSets.some((item) => item.name === selectedSet)
    ? selectedSet
    : (visibleSets[0]?.name ?? selectedSet);
  const activeSetMeta = SOUL_SET_BY_NAME.get(activeSetName);
  const activeGroups = useMemo(() => {
    const bound = groupsBySet.get(activeSetName) ?? [];
    if (!keyword || activeSetName.toLowerCase().includes(keyword)) return bound;
    const matched = bound.filter((group) => matchesRuleSearch(group, keyword));
    return matched.length > 0 ? matched : bound;
  }, [groupsBySet, activeSetName, keyword]);

  return (
    <div className="rule-set-browser">
      <div className="rule-category-tabs" role="tablist" aria-label="御魂套装 9 分类">
        {SET_CATEGORY_TABS.map((tab) => (
          <Button
            key={tab.key}
            size="xs"
            variant="ghost"
            role="tab"
            aria-selected={category === tab.key}
            className={`rule-category-tab${category === tab.key ? ' active' : ''}`}
            onClick={() => setCategory(tab.key)}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      <div className="rule-set-ribbon" role="listbox" aria-label="选择御魂套装查看流派">
        {visibleSets.map((set) => {
          const active = set.name === activeSetName;
          return (
            <Button
              key={set.suitId}
              size="auto"
              variant="ghost"
              role="option"
              aria-selected={active}
              className={`rule-set-pill${active ? ' active' : ''}`}
              onClick={() => onSelectSet(set.name)}
            >
              <AssetImage className="soul-set-icon" src={set.icon} alt="" />
              <span>{set.name}</span>
            </Button>
          );
        })}
        {visibleSets.length === 0 && (
          <p className="discard-help">没有匹配「{searchQuery}」的御魂套装或式神流派。</p>
        )}
      </div>

      {activeSetMeta && (
        <div className="rule-set-detail">
          <div className="rule-set-detail-head">
            <div className="rule-set-detail-title">
              <AssetImage className="rule-set-detail-icon" src={activeSetMeta.icon} alt="" />
              <h4>
                {activeSetMeta.name} · {activeGroups.length} 条式神需求流派
              </h4>
            </div>
            <Button
              size="sm"
              variant="secondary"
              className="outline"
              disabled={disabled}
              onClick={() => onAddGroupForSet(activeSetMeta.name)}
            >
              + 新增流派
            </Button>
          </div>

          <div className="rule-archetype-grid">
            {activeGroups.map((group) => (
              <RuleFlowCard
                key={group.id}
                setName={activeSetMeta.name}
                group={group}
                disabled={disabled}
                onToggle={(enabled) => onToggleGroup(group.id, enabled)}
                onEdit={() => onEditGroup(group.id)}
              />
            ))}
          </div>
          {activeGroups.length === 0 && (
            <p className="discard-help">
              当前套装暂无独立流派规则，可点击「+ 新增流派」补充，或依赖跨套兜底规则。
            </p>
          )}
        </div>
      )}
    </div>
  );
}
