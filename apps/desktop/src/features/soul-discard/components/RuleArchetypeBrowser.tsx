/** @file 「按式神流派（A1–A14）」聚合视图：按 14 类式神需求查看涉及套装并一键批量开关。 */
import { useMemo } from 'react';
import { Button } from '@zaiji/ui';
import { AssetImage } from '../../../shared/components/AssetImage';
import { SOUL_ARCHETYPES } from '../model/soul-archetypes';
import type { SoulArchetypeCode, SoulRuleGroup } from '../model/rule-preset-types';
import { SOUL_SET_BY_NAME } from './rule-ui-format';

/** RuleArchetypeBrowser 的输入与回调契约。 */
interface RuleArchetypeBrowserProps {
  readonly groups: readonly SoulRuleGroup[];
  readonly searchQuery: string;
  readonly disabled: boolean;
  readonly onBatchToggleArchetype: (code: SoulArchetypeCode, enabled: boolean) => void;
  readonly onJumpToSet: (setName: string) => void;
}

/**
 * 按 14 大式神流派聚合展示涉及御魂套装、代表式神及批量启停操作，点选套装可直达单套流派详情。
 * @param props 规则组数组、搜索关键词、禁用态与操作回调。
 * @returns 按式神流派视图。
 */
export function RuleArchetypeBrowser({
  groups,
  searchQuery,
  disabled,
  onBatchToggleArchetype,
  onJumpToSet,
}: RuleArchetypeBrowserProps) {
  const keyword = searchQuery.trim().toLowerCase();

  const entries = useMemo(() => {
    return SOUL_ARCHETYPES.map((def) => {
      const bound = groups.filter((group) => group.archetype === def.code);
      const setNames = [...new Set(bound.flatMap((group) => group.setNames))];
      const enabledCount = bound.filter((group) => group.enabled).length;
      const heroes = [...new Set([...def.defaultHeroes, ...bound.flatMap((g) => g.heroes ?? [])])];
      return { def, bound, setNames, enabledCount, heroes };
    }).filter(({ def, setNames, heroes }) => {
      if (!keyword) return true;
      return (
        def.code.toLowerCase().includes(keyword) ||
        def.name.toLowerCase().includes(keyword) ||
        def.description.toLowerCase().includes(keyword) ||
        heroes.some((hero) => hero.toLowerCase().includes(keyword)) ||
        setNames.some((set) => set.toLowerCase().includes(keyword))
      );
    });
  }, [groups, keyword]);

  if (entries.length === 0) {
    return <p className="discard-help">没有匹配「{searchQuery}」的式神流派或关联套装。</p>;
  }

  return (
    <div className="rule-archetype-grid" aria-label="按式神流派查看规则">
      {entries.map(({ def, bound, setNames, enabledCount, heroes }) => {
        const allEnabled = bound.length > 0 && enabledCount === bound.length;
        return (
          <article key={def.code} className="rule-flow-card" aria-label={def.shortLabel}>
            <header className="rule-flow-head">
              <div className="rule-flow-title">
                <strong>{def.shortLabel}</strong>
                <span className="discard-meta">
                  已启用 {enabledCount}/{bound.length} 条
                </span>
              </div>
              {bound.length > 0 && (
                <Button
                  size="xs"
                  variant="secondary"
                  className="rule-mini-btn"
                  disabled={disabled}
                  onClick={() => onBatchToggleArchetype(def.code, !allEnabled)}
                >
                  {allEnabled ? '全部停用' : '全部启用'}
                </Button>
              )}
            </header>

            <p className="rule-flow-slots">{def.description}</p>

            <div className="rule-hero-row" aria-label="代表式神">
              {heroes.slice(0, 6).map((hero) => (
                <span key={hero} className="rule-hero-chip">
                  {hero}
                </span>
              ))}
            </div>

            {setNames.length > 0 ? (
              <div className="rule-archetype-sets" aria-label="涉及御魂套装">
                {setNames.map((setName) => {
                  const meta = SOUL_SET_BY_NAME.get(setName);
                  return (
                    <Button
                      key={setName}
                      size="xs"
                      variant="ghost"
                      className="rule-set-jump-chip"
                      onClick={() => onJumpToSet(setName)}
                    >
                      {meta && <AssetImage className="rule-set-mini-icon" src={meta.icon} alt="" />}
                      <span>{setName}</span>
                    </Button>
                  );
                })}
              </div>
            ) : (
              <span className="discard-meta">跨套自动生效（覆盖全部 78 套御魂）</span>
            )}
          </article>
        );
      })}
    </div>
  );
}
