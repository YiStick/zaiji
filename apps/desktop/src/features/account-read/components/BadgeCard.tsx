/** @file 展示角色空间徽章及其持有状态，复用 @zaiji/ui Badge。 */
import { useState } from 'react';
import { Badge } from '@zaiji/ui';
import support1 from '../../../shared/catalog/data/badge-support/support-1.json';
import support2 from '../../../shared/catalog/data/badge-support/support-2.json';
import support3 from '../../../shared/catalog/data/badge-support/support-3.json';
import { AssetImage } from '../../../shared/components/AssetImage';
import type { BadgeRecord } from '../../../shared/types/account-types';

/** 徽章资料和由账号快照判断出的持有状态。 */
type BadgeView = BadgeRecord & {
  /** 已读取时为是否持有；null 表示持有状态未读取。 */
  held: boolean | null;
};

/** 游戏应援挂件编号、名称及素材状态。 */
const supportCatalog = new Map(
  [...support1, ...support2, ...support3].map((item) => [String(item.id), item]),
);

/** 游戏徽章墙配置了粒子或扫光的徽章编号。 */
const animatedBadges = new Set([
  950060, 950061, 950074, 950075, 950076, 950145, 950146, 911074, 950156, 1482587, 1482594,
]);

/** BadgeCard 的输入与交互契约，各字段保留业务说明。 */
interface BadgeCardProps {
  /** 待展示的徽章。 */ badge: BadgeView;
}

/**
 * 展示一枚徽章，图片缺失时使用占位；未获得的图片以灰度显示。
 * @param props 游戏资料与当前账号持有状态。
 * @returns 徽章卡片。
 */
export function BadgeCard({ badge }: BadgeCardProps) {
  /** 图片加载失败时显示占位，不把配置路径误当成素材。 */
  const [failed, setFailed] = useState(false);
  /** 应援徽章由底框和该账号对应式神共同构成。 */
  const isSupport = badge.name?.startsWith('应援·') === true;
  /** hero 是已核对的应援式神资料；编号缺失时保留未读取提示。 */
  const hero = badge.supportId == null ? undefined : supportCatalog.get(String(badge.supportId));
  return (
    <article className={`honor-badge ${badge.held === false ? 'badge-unheld' : ''}`}>
      <div
        className={`honor-badge-image ${badge.held && animatedBadges.has(badge.id) ? 'honor-badge-animated' : ''}`}
      >
        {isSupport && badge.held && hero?.available && (
          <AssetImage
            className="support-hero"
            src={`/assets/badge-support/${hero.id}.png`}
            alt={`应援式神：${hero.name}`}
            loading="lazy"
          />
        )}
        {isSupport && badge.held && !hero?.available ? (
          <span>{hero ? '挂件图标缺失' : '应援式神未读取'}</span>
        ) : failed ? (
          <span>暂无图标</span>
        ) : (
          <AssetImage
            className={isSupport ? 'support-frame' : undefined}
            src={`/assets/badges/${badge.id}.png`}
            alt=""
            loading="lazy"
            onError={() => setFailed(true)}
          />
        )}
      </div>
      <div className="honor-badge-body">
        <strong>{badge.name || `徽章 ${badge.id}`}</strong>
        <Badge
          className="honor-status"
          tone={badge.held === null ? 'warning' : badge.held ? 'success' : 'neutral'}
        >
          {badge.held === null ? '状态未读取' : badge.held ? '已获得' : '未获得'}
        </Badge>
        {isSupport && badge.held && (
          <p>
            {hero
              ? `应援式神：${hero.name}${hero.available ? '' : '（图标缺失）'}`
              : '应援式神未读取，请重新读取账号'}
          </p>
        )}
        {badge.category && <p className="honor-category">{badge.category}</p>}
        {badge.description && <p>{badge.description}</p>}
      </div>
    </article>
  );
}
