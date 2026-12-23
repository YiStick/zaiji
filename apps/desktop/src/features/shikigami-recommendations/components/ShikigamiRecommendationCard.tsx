/** @file 单个式神推荐卡片，呈现使用率、养成梯队、技能门槛、覆盖场景及账号练度对比。 */
import { useId } from 'react';
import { RarityBadge, ShikigamiAvatar } from '@zaiji/game-assets';
import { Button } from '@zaiji/ui';
import type { ShikigamiRecommendationItem } from '../model/recommendation-types';

/** 卡片只接收聚合后的推荐条目与详情打开回调。 */
interface ShikigamiRecommendationCardProps {
  /** 单个推荐式神的统计、技能建议与账号对比数据。 */
  readonly item: ShikigamiRecommendationItem;
  /** 点击详情按钮时通知页面打开详情弹框。 */
  readonly onOpenDetail: (item: ShikigamiRecommendationItem) => void;
}

/**
 * 将 0 至 1 的使用率格式化为带一位小数的百分比。
 * @param rate 使用率小数。
 * @returns 如 23.8% 的展示文本。
 */
function formatUsageRate(rate: number): string {
  return `${(rate * 100).toFixed(1)}%`;
}

/**
 * 格式化黑蛋消耗预估文案，区分免黑蛋与区间消耗。
 * @param minEggs 最低可用门槛所需黑蛋数。
 * @param targetEggs 推荐满配所需黑蛋数。
 * @returns 面向玩家的黑蛋成本提示。
 */
function formatBlackEggCost(minEggs: number, targetEggs: number): string {
  if (minEggs === 0 && targetEggs === 0) return '无需黑蛋';
  if (minEggs === targetEggs) return `约 ${targetEggs} 黑蛋`;
  return `约 ${minEggs}–${targetEggs} 黑蛋`;
}

/**
 * 格式化账号当前最高实例的简短练度描述。
 * @param item 推荐式神条目。
 * @returns 星级与技能等级摘要，未持有时返回空串。
 */
function formatAccountProgress(item: ShikigamiRecommendationItem): string {
  const ownership = item.ownership;
  if (!ownership || ownership.ownedCount === 0) return '';
  const parts: string[] = [];
  if (ownership.bestStar !== null) parts.push(`${ownership.bestStar}星`);
  if (ownership.bestSkillText !== null) parts.push(`技能 ${ownership.bestSkillText}`);
  return parts.join(' · ');
}

/**
 * 渲染单个式神养成推荐卡片。
 * @param props 推荐式神条目与打开详情回调。
 * @returns 语义清晰的推荐卡片文章块。
 */
export function ShikigamiRecommendationCard({
  item,
  onOpenDetail,
}: ShikigamiRecommendationCardProps) {
  /** titleId 关联卡片的可访问标题。 */
  const titleId = useId();
  /** skill 与 ownership 分别承载技能门槛与可选的账号练度对比。 */
  const skill = item.skillRecommendation;
  const ownership = item.ownership;
  /** visibleCategories 最多在卡片表面展示四个高频场景，避免标签过多挤压布局。 */
  const visibleCategories = item.categoryStats.slice(0, 4);
  const hiddenCategoryCount = item.categoryStats.length - visibleCategories.length;
  /** sampleLineups 展示最具代表性的前两套适配阵容名称。 */
  const sampleTitles = item.lineups
    .slice(0, 2)
    .map((lineup) => lineup.title)
    .join('、');
  const sampleText =
    item.lineups.length > 2 ? `${sampleTitles} 等 ${item.lineups.length} 套` : sampleTitles;
  /** currentProgress 展示已持有实例练度，isUnowned 标识已读取账号下的明确缺失。 */
  const currentProgress = formatAccountProgress(item);
  const isUnowned = ownership?.status === 'unowned';
  const ownershipStatusText = isUnowned
    ? '当前缺失 · 未拥有'
    : `${ownership?.statusLabel ?? ''}${ownership && ownership.ownedCount > 1 ? ` · 持有 ${ownership.ownedCount} 只` : ''}`;

  return (
    <article
      className="shikigami-rec-card"
      data-ownership={ownership?.status ?? 'unlinked'}
      aria-labelledby={titleId}
    >
      <header className="shikigami-rec-card-head">
        <div className="shikigami-rec-identity">
          <div className="shikigami-rec-avatar-wrap">
            <ShikigamiAvatar src={item.avatar} name={item.name} className="shikigami-rec-avatar" />
            {isUnowned && (
              <span className="shikigami-rec-missing-stamp" aria-hidden="true">
                缺
              </span>
            )}
          </div>

          <div className="shikigami-rec-title-group">
            <div className="shikigami-rec-name-row">
              <h3 id={titleId} className="shikigami-rec-name">
                {item.name}
              </h3>
              <RarityBadge rarity={item.rarity} size="sm" />
            </div>
            <div className="shikigami-rec-badges">
              {isUnowned && <span className="shikigami-rec-missing-badge">当前缺失</span>}
              <span className="shikigami-rec-tier-badge" data-tier={item.tier}>
                {item.tierLabel}
              </span>
              <span
                className={`shikigami-rec-tag ${item.blackEggPriority === 'none' ? 'is-black-egg-none' : ''}`.trim()}
              >
                {item.blackEggLabel}
              </span>
              {item.isCollaboration && <span className="shikigami-rec-tag">联动</span>}
              {item.multiCopyLineupCount > 0 && <span className="shikigami-rec-tag">可二号机</span>}
            </div>
          </div>
        </div>

        <div
          className="shikigami-rec-usage"
          aria-label={`使用率 ${formatUsageRate(item.usageRate)}`}
        >
          <strong className="shikigami-rec-usage-rate">{formatUsageRate(item.usageRate)}</strong>
          <span className="shikigami-rec-usage-sub">
            {item.appearanceCount} 套 · {item.categoryCount} 场景
          </span>
          {item.releaseDate && (
            <span className="shikigami-rec-usage-sub">上线 {item.releaseDate}</span>
          )}
        </div>
      </header>

      <div className="shikigami-rec-skill-box">
        <div className="shikigami-rec-skill-row">
          <div className="shikigami-rec-skill-patterns">
            {skill.minimumPattern === skill.targetPattern ? (
              <span className="shikigami-rec-pattern-pill">推荐技能 {skill.targetPattern}</span>
            ) : (
              <>
                <span className="shikigami-rec-pattern-pill">可用 {skill.minimumPattern}</span>
                <span className="shikigami-rec-pattern-pill">满配 {skill.targetPattern}</span>
              </>
            )}
          </div>
          <span className="shikigami-rec-skill-meta">
            推荐 {skill.recommendedStar} 星 ·{' '}
            {formatBlackEggCost(skill.estimatedBlackEggsMin, skill.estimatedBlackEggsTarget)}
          </span>
        </div>
        <p className="shikigami-rec-skill-summary">{skill.summary}</p>
      </div>

      <div className="shikigami-rec-categories" aria-label="覆盖副本场景">
        {visibleCategories.map((stat) => (
          <span key={stat.categoryId} className="shikigami-rec-tag">
            {stat.categoryTitle} {stat.count}
          </span>
        ))}
        {hiddenCategoryCount > 0 && (
          <span className="shikigami-rec-tag">+{hiddenCategoryCount} 场景</span>
        )}
      </div>

      {ownership !== null && (
        <div
          className="shikigami-rec-ownership"
          data-status={ownership.status}
          aria-label={`当前账号状态：${ownershipStatusText}`}
        >
          <span className="shikigami-rec-ownership-status">{ownershipStatusText}</span>
          <span className="shikigami-rec-ownership-detail">
            {currentProgress
              ? `${currentProgress} · ${ownership.gapSummary}`
              : ownership.gapSummary}
          </span>
        </div>
      )}

      <footer className="shikigami-rec-card-footer">
        <span className="shikigami-rec-sample" title={sampleText}>
          {sampleText || '暂无适配阵容明细'}
        </span>
        <Button size="sm" variant="secondary" onClick={() => onOpenDetail(item)}>
          详情与阵容
        </Button>
      </footer>
    </article>
  );
}
