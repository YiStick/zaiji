/** @file 按名称、套装和绑定查找御魂方案，并在旁边浏览选中方案的具体号位。 */
import { useState } from 'react';
import { Button, FilterChip, Input } from '@zaiji/ui';
import { soulDisplayIdentity } from '../../souls/souls';
import type { SoulPlanEntry, SoulPlanGroupView } from '../model/soul-plan-list';
import { SoulPlanDetails } from './SoulPlanDetails';

/** 当前档案已关联的方案和数据范围。 */
interface SoulPlanBrowserProps {
  /** 按游戏槽位顺序排列的配装。 */
  readonly entries: readonly SoulPlanEntry[];
  /** 游戏原始分组，null 表示未读取到分组资料。 */
  readonly groups: readonly SoulPlanGroupView[] | null;
  /** 库存是否已完整读取，影响缺件提示。 */
  readonly inventoryRead: boolean;
}

/** 展示列表和当前配装。@param props 方案列表与数据状态。@returns 可筛选、可切换的浏览区。 */
export function SoulPlanBrowser({ entries, groups, inventoryRead }: SoulPlanBrowserProps) {
  /** query、groupId 保存当前筛选，selectedIndex 保存主动选择的配装槽号。 */
  const [query, setQuery] = useState('');
  const [groupId, setGroupId] = useState('');
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  /** scoped、search、visible 均保留原始顺序和名称，只在比较时统一宽度与大小写。 */
  const scoped = groups?.find((group) => group.id === groupId)?.entries ?? entries;
  const search = query.trim().normalize('NFKC').toLocaleLowerCase('zh-CN');
  const visible = scoped.filter((entry) =>
    [
      entry.name,
      entry.combination?.name,
      ...entry.souls.map((soul) => soulDisplayIdentity(soul).name),
      ...(entry.bindings ?? []),
    ].some((label) => label?.normalize('NFKC').toLocaleLowerCase('zh-CN').includes(search)),
  );
  /** selected 在原选择不匹配时展示搜索结果第一项。 */
  const selected = visible.find((entry) => entry.index === selectedIndex) ?? visible[0];
  /** 切换方案分组并显示第一条结果。@param id 分组编号，空字符串表示全部。@returns 无。 */
  function selectGroup(id: string): void {
    setGroupId(id);
    setSelectedIndex(null);
  }

  return (
    <div className="soul-plans-layout">
      {groups === null && <p className="soul-plan-group-note">这份快照未记录游戏内分组。</p>}
      {groups && groups.length > 0 && (
        <div className="soul-plan-groups" role="group" aria-label="游戏内御魂方案分组">
          <FilterChip active={!groupId} count={entries.length} onToggle={() => selectGroup('')}>
            全部方案
          </FilterChip>
          {groups.map((group) => (
            <FilterChip
              key={group.id}
              active={groupId === group.id}
              count={group.entries.length}
              onToggle={() => selectGroup(group.id)}
            >
              {group.name}
            </FilterChip>
          ))}
        </div>
      )}
      <aside className="soul-plans-library" aria-label="方案列表">
        <label className="soul-plans-search">
          查找方案
          <Input
            type="search"
            controlSize="lg"
            value={query}
            placeholder="方案名称、套装或队伍"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <p className="soul-plans-count" role="status">
          {search ? `${visible.length} / ${scoped.length}` : scoped.length} 套方案
        </p>
        <ul className="soul-plan-list">
          {visible.map((entry) => (
            <li key={entry.index}>
              <Button
                size="auto"
                variant="ghost"
                active={selected?.index === entry.index}
                className="soul-plan-item-btn"
                onClick={() => setSelectedIndex(entry.index)}
              >
                <strong>{entry.name}</strong>
                <span className="soul-plan-count">{entry.count} 件</span>
                <span className="soul-plan-caption">
                  {entry.combination?.name ?? '御魂记录待补全'}
                </span>
              </Button>
            </li>
          ))}
        </ul>
      </aside>
      {selected ? (
        <SoulPlanDetails key={selected.index} plan={selected} inventoryRead={inventoryRead} />
      ) : (
        <section className="soul-plan-detail soul-plan-no-results">
          <h2>{search ? '没有匹配的方案' : '当前分组暂无方案'}</h2>
          {search && (
            <Button size="sm" variant="secondary" onClick={() => setQuery('')}>
              清空搜索
            </Button>
          )}
        </section>
      )}
    </div>
  );
}
