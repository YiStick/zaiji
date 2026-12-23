/** @file 博主推荐详情弹框，复用 @zaiji/ui Dialog 展示活跃依据、核验明细与仓库联动入口。 */
import { Button, Dialog } from '@zaiji/ui';
import { CREATOR_CATEGORY_META } from '../model/creator-catalog';
import type { CreatorProfile, CreatorRepoSection } from '../model/creator-types';
import { CreatorAvatar } from './CreatorAvatar';
import { CreatorDetailPlatforms } from './CreatorDetailPlatforms';

/** 详情弹框的输入与交互回调。 */
interface CreatorDetailDialogProps {
  /** 当前正在查阅的博主档案。 */
  readonly creator: CreatorProfile;
  /** 该博主当前是否已被收藏。 */
  readonly isFavorite: boolean;
  /** 关闭详情弹框回调。 */
  readonly onClose: () => void;
  /** 切换收藏状态回调。 */
  readonly onToggleFavorite: (creatorId: string) => void;
  /** 复制链接或昵称并提示回调。 */
  readonly onCopy: (text: string, successMessage: string) => void;
  /** 跳转客户端对应内置模块的回调。 */
  readonly onOpenSection?: (section: string) => void;
}

/**
 * 渲染博主详情模态弹框，完整展示活跃核查依据、社区提示、四平台核验明细与联动入口。
 * @param props 博主数据、收藏态及页面交互回调。
 * @returns 复用共享样式与焦点管理的宽版 DetailDialog。
 */
export function CreatorDetailDialog({
  creator,
  isFavorite,
  onClose,
  onToggleFavorite,
  onCopy,
  onOpenSection,
}: CreatorDetailDialogProps) {
  /** primaryMeta 提供主攻赛道名称。 */
  const primaryMeta = CREATOR_CATEGORY_META[creator.primaryCategory];

  /** 跳转关联页面并关闭当前详情弹框。@param section 目标页面编号。@returns 无返回值。 */
  function handleJump(section: CreatorRepoSection): void {
    onOpenSection?.(section);
    onClose();
  }

  return (
    <Dialog
      open
      title={creator.name}
      onClose={onClose}
      closeLabel="关闭"
      size="xl"
      className="cr-detail-dialog"
      footer={
        <div className="cr-detail-footer">
          <Button
            size="sm"
            variant={isFavorite ? 'primary' : 'secondary'}
            aria-pressed={isFavorite}
            onClick={() => onToggleFavorite(creator.id)}
          >
            {isFavorite ? '已收藏该博主' : '收藏该博主'}
          </Button>
        </div>
      }
    >
      <div className="cr-detail-content">
        <div className="cr-detail-hero">
          <CreatorAvatar creator={creator} />
          <div className="cr-detail-hero-meta">
            <p className="cr-detail-role">{creator.roleLabel}</p>
            <div className="cr-track-list">
              <span className={`cr-track-badge cr-track-badge--${creator.primaryCategory}`}>
                主攻 {primaryMeta.label}
              </span>
              {creator.secondaryCategories?.map((category) => (
                <span key={category} className="cr-secondary-badge">
                  兼顾 {CREATOR_CATEGORY_META[category].label}
                </span>
              ))}
            </div>
            {creator.aliases && creator.aliases.length > 0 && (
              <p className="cr-detail-aliases">常用别称：{creator.aliases.join(' / ')}</p>
            )}
          </div>
        </div>

        <section className="cr-detail-section">
          <h3>内容特色与定位</h3>
          <p className="cr-detail-text">{creator.summary}</p>
          <div className="cr-tag-list">
            {creator.tags.map((tag) => (
              <span key={tag} className="cr-tag-chip">
                {tag}
              </span>
            ))}
          </div>
        </section>

        <section className="cr-detail-section cr-evidence-box">
          <h3>2024–2026 活跃核查依据</h3>
          <p className="cr-detail-text">{creator.activeEvidence}</p>
        </section>

        {creator.communityNote && (
          <section className="cr-detail-section cr-community-note" role="note">
            <h3>社区复核提示</h3>
            <p className="cr-detail-text">{creator.communityNote}</p>
          </section>
        )}

        <CreatorDetailPlatforms creator={creator} onCopy={onCopy} />

        {creator.extraLinks && creator.extraLinks.length > 0 && (
          <section className="cr-detail-section">
            <h3>补充公开入口</h3>
            <div className="cr-extra-links">
              {creator.extraLinks.map((item) => (
                <a
                  key={item.url}
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  className="outline cr-link-btn"
                >
                  {item.label} ↗
                </a>
              ))}
            </div>
          </section>
        )}

        {creator.repoLinks && creator.repoLinks.length > 0 && (
          <section className="cr-detail-section">
            <h3>崽记客户端联动</h3>
            <div className="cr-repo-links">
              {creator.repoLinks.map((link) => (
                <Button
                  key={`${link.section}-${link.label}`}
                  size="xs"
                  variant="ghost"
                  className="cr-repo-btn"
                  onClick={() => handleJump(link.section)}
                >
                  <span>{link.label}</span>
                  <span aria-hidden="true">→</span>
                </Button>
              ))}
            </div>
          </section>
        )}
      </div>
    </Dialog>
  );
}
