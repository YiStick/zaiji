/** @file 根据游戏读取的资源名称和编号展示分类盘点。 */
import type { AssetItem } from '../../../shared/types/asset-types';
import { nameResources } from '../model/name-resources';
import { resourceGroups } from '../model/resource-groups';
import { ResourceCard } from './ResourceCard';
import { TimedResourceInventory } from './TimedResourceInventory';

/** ResourceInventory 的输入与交互契约，各字段保留业务说明。 */
interface ResourceInventoryProps {
  /** 游戏实际返回的资源列表；空数组表示已读取为空，空值表示未读取。 */
  items: AssetItem[] | null | undefined;
  /** 资源域是否发生读取失败（区分读取失败与未读取）。 */
  readFailed?: boolean;
}

/**
 * 展示已读取资源；找不到配置的资源保留未读取或读取失败状态，不推断数量。
 * @param props 当前账号资源列表与失败标记。
 * @returns 按用途分组的资源卡片。
 */
export function ResourceInventory({ items, readFailed = false }: ResourceInventoryProps) {
  /** 按游戏名称精确匹配，避免相似名称对应错误编号。 */
  const byName = new Map<string, AssetItem[]>();
  for (const item of nameResources(items) ?? []) {
    if (typeof item.name !== 'string') continue;
    /** entries 收集当前名称对应的全部资源实例，不合并不同编号的数量。 */
    const entries = byName.get(item.name) ?? [];
    entries.push(item);
    byName.set(item.name, entries);
  }
  return (
    <section className="resource-inventory" aria-label="资产盘点">
      <h3>资产盘点</h3>
      <p>按用途查看常用资源及其数量；未匹配的项目不会按零计算。</p>
      {resourceGroups.map((group) => (
        <section className="resource-group" key={group.title}>
          <h4>{group.title}</h4>
          <div className="resource-grid">
            {group.names.map((name) => {
              /** 同名不同编号分别展示，避免将不同资源混算。 */
              const matches = (byName.get(name) ?? []).filter(
                (item) => name !== '神秘的符咒·限时' || item.amount > 0,
              );
              if (name === '神秘的符咒·限时' && !matches.length) return null;
              return matches.length ? (
                matches.map((item) => (
                  <ResourceCard key={String(item.id)} name={name} item={item} />
                ))
              ) : (
                <ResourceCard key={name} name={name} unavailable={!items} readFailed={readFailed} />
              );
            })}
          </div>
        </section>
      ))}
      <TimedResourceInventory items={items} />
      <p>未匹配的项目不会显示推测数量。</p>
    </section>
  );
}
