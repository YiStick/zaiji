/** @file 展示账号实际持有的限时资源及游戏配置中的截止时间。 */
import { AssetImage } from '../../../shared/components/AssetImage';
import type { AssetItem } from '../../../shared/types/asset-types';
import { isHeldTimedResource, timedDeadline } from '../model/timed-resources';

/** TimedResourceInventory 的输入与交互契约，各字段保留业务说明。 */
interface TimedResourceInventoryProps {
  items: AssetItem[] | null | undefined;
}

/**
 * 将不同期次独立展示，避免合并不同截止时间的道具。
 * @param props 当前账号快照的资源。
 * @returns 限时资源区块。
 */
export function TimedResourceInventory({ items }: TimedResourceInventoryProps) {
  /** held 是游戏名称包含限时且数量大于零的资源。 */
  const held = items?.filter(isHeldTimedResource) ?? [];
  return (
    <section className="resource-group timed-resource-group" aria-label="限时资源">
      <h4>限时资源</h4>
      <p className="timed-resource-note">按期次分别展示持有的限时资源，截止时间来自游戏资料。</p>
      {!items ? (
        <p className="timed-resource-note">资源尚未读取。</p>
      ) : held.length === 0 ? (
        <p className="timed-resource-note">当前没有读取到持有的限时资源。</p>
      ) : (
        <div className="resource-grid">
          {held.map((item) => {
            /** deadline 是游戏原文中标明的有效期，variant 区分不同期次。 */
            const deadline = timedDeadline(item.description);
            const variant = typeof item.variant === 'string' ? item.variant : null;
            return (
              <div className="resource-card timed-resource-card" key={String(item.id)}>
                <AssetImage
                  className="resource-icon"
                  src="/assets/resources/mystery-amulet.png"
                  alt=""
                  hidden={!item.name?.startsWith('神秘的符咒')}
                />
                <div className="resource-card-content">
                  <span>{item.name}</span>
                  <strong>{item.amount.toLocaleString()}</strong>
                  {variant && <small>{variant}</small>}
                  <small>{deadline ? `有效期至 ${deadline}` : '有效期未读取'}</small>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
