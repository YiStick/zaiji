/** @file 全量 78 套御魂 PNG 图标多选网格，按普通 57 / 首领 13 / 助势 8 分组并支持快捷全选。 */
import { useMemo, useState } from 'react';
import { Button, Input } from '@zaiji/ui';
import { AssetImage } from '../../../shared/components/AssetImage';
import { SOUL_ALL_SET_GROUPS, type SoulSetOption } from '../model/rule-preset-types';

/** 套装分组过滤键值。 */
type SetCategoryFilter = 'all' | 'ordinary' | 'boss' | 'assist';

/** 全量 78 套御魂平铺数组。 */
const allSets: readonly SoulSetOption[] = [
  ...SOUL_ALL_SET_GROUPS.ordinary,
  ...SOUL_ALL_SET_GROUPS.boss,
  ...SOUL_ALL_SET_GROUPS.assist,
];

/** SoulSetIconGrid 的输入与变更契约。 */
interface SoulSetIconGridProps {
  /** 当前规则组已选中的套装名列表。 */
  readonly selected: readonly string[];
  /** 是否禁用交互。 */
  readonly disabled?: boolean;
  /** 选中套装变更回调。 */
  readonly onChange: (next: string[]) => void;
}

/**
 * 渲染 78 套御魂 PNG 图标多选网格，支持按普通/首领/助势切换与快捷全选/清空。
 * @param props 已选套装、禁用态与更新回调。
 * @returns 可视化御魂套装选择器。
 */
export function SoulSetIconGrid({ selected, disabled = false, onChange }: SoulSetIconGridProps) {
  const [category, setCategory] = useState<SetCategoryFilter>('all');
  const [query, setQuery] = useState('');
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const visibleSets = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    const base = category === 'all' ? allSets : SOUL_ALL_SET_GROUPS[category];
    return keyword ? base.filter((item) => item.name.toLowerCase().includes(keyword)) : base;
  }, [category, query]);

  /** 切换单套御魂选中态。@param name 套装名。@returns 无返回值。 */
  function toggle(name: string): void {
    if (disabled) return;
    if (selectedSet.has(name)) onChange(selected.filter((item) => item !== name));
    else onChange([...selected, name]);
  }

  /** 将当前可见分组全部加入选中集合。@returns 无返回值。 */
  function selectVisible(): void {
    if (disabled) return;
    const next = new Set(selected);
    for (const item of visibleSets) next.add(item.name);
    onChange([...next]);
  }

  /** 从选中集合移除当前可见分组。@returns 无返回值。 */
  function clearVisible(): void {
    if (disabled) return;
    const drop = new Set(visibleSets.map((item) => item.name));
    onChange(selected.filter((name) => !drop.has(name)));
  }

  const tabs: ReadonlyArray<{ readonly key: SetCategoryFilter; readonly label: string }> = [
    { key: 'all', label: `全部 (${allSets.length})` },
    { key: 'ordinary', label: `普通 (${SOUL_ALL_SET_GROUPS.ordinary.length})` },
    { key: 'boss', label: `首领 (${SOUL_ALL_SET_GROUPS.boss.length})` },
    { key: 'assist', label: `助势 (${SOUL_ALL_SET_GROUPS.assist.length})` },
  ];

  return (
    <div className="soul-set-picker">
      <div className="soul-set-toolbar">
        <div className="rule-chip-row" role="group" aria-label="御魂套装分类">
          {tabs.map((tab) => (
            <Button
              key={tab.key}
              size="xs"
              variant="ghost"
              className={`rule-chip${category === tab.key ? ' active' : ''}`}
              active={category === tab.key}
              onClick={() => setCategory(tab.key)}
            >
              {tab.label}
            </Button>
          ))}
        </div>
        <div className="soul-set-actions">
          <Input
            controlSize="sm"
            type="search"
            className="soul-set-search"
            aria-label="筛选御魂套装"
            placeholder="筛选套装名…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <Button
            size="sm"
            variant="secondary"
            className="outline"
            disabled={disabled}
            onClick={selectVisible}
          >
            全选本组
          </Button>
          <Button
            size="sm"
            variant="secondary"
            className="outline"
            disabled={disabled}
            onClick={clearVisible}
          >
            清空本组
          </Button>
        </div>
      </div>

      <div className="soul-set-grid" role="group" aria-label="选择适用御魂套装">
        {visibleSets.map((item) => {
          const active = selectedSet.has(item.name);
          return (
            <Button
              key={item.suitId}
              size="auto"
              variant="ghost"
              className={`soul-set-tile${active ? ' active' : ''}`}
              active={active}
              disabled={disabled}
              onClick={() => toggle(item.name)}
            >
              <AssetImage className="soul-set-icon" src={item.icon} alt="" />
              <span>{item.name}</span>
            </Button>
          );
        })}
      </div>
    </div>
  );
}
