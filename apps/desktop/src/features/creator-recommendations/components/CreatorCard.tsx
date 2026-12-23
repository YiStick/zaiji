/** @file 博主推荐 3 列精装名片卡组件，使用 React.memo 避免无关重渲染。 */
import { memo } from 'react';
import { Button, IconButton } from '@zaiji/ui';
import { CREATOR_CATEGORY_META } from '../model/creator-catalog';
import type { CreatorProfile } from '../model/creator-types';
import { CreatorAvatar, getCreatorMonogram } from './CreatorAvatar';
import { CreatorPlatformActions } from './CreatorPlatformActions';

export { getCreatorMonogram };

/** 博主名片卡的输入与事件回调。 */
interface CreatorCardProps {
  /** 待展示的博主档案。 */
  readonly creator: CreatorProfile;
  /** 该博主是否已被用户收藏。 */
  readonly isFavorite: boolean;
  /** 切换收藏状态的稳定回调。 */
  readonly onToggleFavorite: (creatorId: string) => void;
  /** 打开博主详情弹框的稳定回调。 */
  readonly onOpenDetail: (creator: CreatorProfile) => void;
  /** 跳转至客户端御魂整理或阵容推荐页面的可选回调。 */
  readonly onOpenSection?: (section: string) => void;
}

/**
 * 渲染单张精选名片卡，承载赛道徽章、收藏、简介、标签、仓库联动与平台彩色图标入口。
 * @param props 博主数据、收藏态与交互回调。
 * @returns 带不透明主题表面的名片卡片元素。
 */
export const CreatorCard = memo(function CreatorCard({
  creator,
  isFavorite,
  onToggleFavorite,
  onOpenDetail,
  onOpenSection,
}: CreatorCardProps) {
  /** primaryMeta 提供主攻赛道短文案；favLabel 用于收藏按钮无障碍提示。 */
  const primaryMeta = CREATOR_CATEGORY_META[creator.primaryCategory];
  const favLabel = isFavorite ? `取消收藏 ${creator.name}` : `收藏 ${creator.name}`;

  return (
    <article className="cr-panel cr-card" aria-label={creator.name}>
      <div className="cr-card-header">
        <CreatorAvatar creator={creator} />
        <div className="cr-card-identity">
          <div className="cr-card-title-row">
            <h3 className="cr-card-name">{creator.name}</h3>
            <IconButton
              label={favLabel}
              size="xs"
              shape="default"
              variant="ghost"
              active={isFavorite}
              className="cr-fav-btn"
              onClick={() => onToggleFavorite(creator.id)}
              customIcon={
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill={isFavorite ? 'currentColor' : 'none'}
                  stroke="currentColor"
                  strokeWidth="1.9"
                  aria-hidden="true"
                >
                  <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                </svg>
              }
            />
          </div>
          <p className="cr-card-role">{creator.roleLabel}</p>
          <div className="cr-track-list">
            <span className={`cr-track-badge cr-track-badge--${creator.primaryCategory}`}>
              {primaryMeta.label}
            </span>
            {creator.secondaryCategories?.map((category) => (
              <span key={category} className="cr-secondary-badge">
                兼顾 {CREATOR_CATEGORY_META[category].shortLabel}
              </span>
            ))}
          </div>
        </div>
      </div>

      <p className="cr-card-summary">{creator.summary}</p>

      <div className="cr-tag-list" aria-label="擅长玩法标签">
        {creator.tags.map((tag) => (
          <span key={tag} className="cr-tag-chip">
            {tag}
          </span>
        ))}
      </div>

      {creator.repoLinks && creator.repoLinks.length > 0 && (
        <div className="cr-repo-links">
          {creator.repoLinks.map((link) => (
            <Button
              key={`${link.section}-${link.label}`}
              size="xs"
              variant="ghost"
              className="cr-repo-btn"
              onClick={() => onOpenSection?.(link.section)}
            >
              <span>{link.label}</span>
              <span aria-hidden="true">→</span>
            </Button>
          ))}
        </div>
      )}

      <div className="cr-card-footer">
        <CreatorPlatformActions creator={creator} />
        <Button size="sm" variant="secondary" onClick={() => onOpenDetail(creator)}>
          查看详情
        </Button>
      </div>
    </article>
  );
});
