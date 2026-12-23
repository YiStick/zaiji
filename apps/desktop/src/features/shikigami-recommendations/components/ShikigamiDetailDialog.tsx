/** @file 式神养成详情弹框，展示技能门槛、账号实例对比、分场景覆盖与适配阵容来源。 */
import { RarityBadge, ShikigamiAvatar } from '@zaiji/game-assets';
import { Button, Dialog, ProgressBarBlock } from '@zaiji/ui';
import type { ShikigamiRecommendationItem } from '../model/recommendation-types';
import { ShikigamiLineupList } from './ShikigamiLineupList';

/** 详情弹框消费单个推荐式神条目、关闭函数及可选的阵容页跳转回调。 */
interface ShikigamiDetailDialogProps {
  /** 当前查看的式神推荐完整条目。 */
  readonly item: ShikigamiRecommendationItem;
  /** 关闭详情弹框并恢复触发焦点。 */
  readonly onClose: () => void;
  /** 可选跳转至「阵容推荐」页面浏览完整一图流。 */
  readonly onOpenLineupRecommendations?: () => void;
}

/**
 * 格式化黑蛋消耗区间。
 * @param minEggs 最低可用黑蛋数。
 * @param targetEggs 推荐满配黑蛋数。
 * @returns 可读中文说明。
 */
function formatBlackEggRange(minEggs: number, targetEggs: number): string {
  if (minEggs === 0 && targetEggs === 0) return '0（无需黑蛋）';
  if (minEggs === targetEggs) return `${targetEggs} 颗`;
  return `${minEggs} – ${targetEggs} 颗`;
}

/**
 * 渲染式神推荐详情弹框。
 * @param props 式神数据、关闭与导航回调。
 * @returns 复用 DetailDialog 的宽幅详情弹框。
 */
export function ShikigamiDetailDialog({
  item,
  onClose,
  onOpenLineupRecommendations,
}: ShikigamiDetailDialogProps) {
  /** skill 与 ownership 分别代表技能养成建议与账号实况对比。 */
  const skill = item.skillRecommendation;
  const ownership = item.ownership;
  /** usagePercent 为占有效阵容总数的百分比，isUnowned 标识已读取账号下明确缺失。 */
  const usagePercent = `${(item.usageRate * 100).toFixed(1)}%`;
  const isUnowned = ownership?.status === 'unowned';

  return (
    <Dialog
      open
      title={`${item.name} · 养成详情`}
      size="xl"
      closeLabel="关闭"
      onClose={onClose}
      footer={
        onOpenLineupRecommendations ? (
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              onClose();
              onOpenLineupRecommendations();
            }}
          >
            前往阵容推荐页
          </Button>
        ) : undefined
      }
    >
      <div className="shikigami-detail-hero">
        <div className="shikigami-detail-hero-main">
          <div className="shikigami-rec-avatar-wrap">
            <ShikigamiAvatar src={item.avatar} name={item.name} className="shikigami-rec-avatar" />
            {isUnowned && (
              <span className="shikigami-rec-missing-stamp" aria-hidden="true">
                缺
              </span>
            )}
          </div>

          <div className="shikigami-detail-hero-copy">
            <div className="shikigami-rec-name-row">
              <h3>{item.name}</h3>
              <RarityBadge rarity={item.rarity} size="sm" />
            </div>
            <div className="shikigami-rec-badges">
              {isUnowned && <span className="shikigami-rec-missing-badge">当前账号未拥有</span>}
              <span className="shikigami-rec-tier-badge" data-tier={item.tier}>
                {item.tierLabel}
              </span>
              <span
                className={`shikigami-rec-tag ${item.blackEggPriority === 'none' ? 'is-black-egg-none' : ''}`.trim()}
              >
                {item.blackEggLabel}
              </span>
              {item.roleTags.map((tag) => (
                <span key={tag} className="shikigami-rec-tag">
                  {tag}
                </span>
              ))}
              {item.isCollaboration && <span className="shikigami-rec-tag">联动限定</span>}
              {item.releaseDate && (
                <span className="shikigami-rec-tag">上线 {item.releaseDate}</span>
              )}
            </div>
            <p>{item.tierSummary}</p>
          </div>
        </div>

        <div className="shikigami-rec-usage">
          <strong className="shikigami-rec-usage-rate">{usagePercent}</strong>
          <span className="shikigami-rec-usage-sub">
            共出场 {item.appearanceCount} 套（必选 {item.coreAppearanceCount} / 备选{' '}
            {item.alternativeOnlyCount}）
          </span>
        </div>
      </div>

      <section className="shikigami-detail-section" aria-label="技能门槛与黑蛋建议">
        <h3>技能等级与养成建议</h3>
        <div className="shikigami-detail-grid">
          <div className="shikigami-detail-stat">
            <span>最低可用门槛</span>
            <strong>{skill.minimumPattern}</strong>
          </div>
          <div className="shikigami-detail-stat">
            <span>推荐满配目标</span>
            <strong>{skill.targetPattern}</strong>
          </div>
          <div className="shikigami-detail-stat">
            <span>推荐培养星级</span>
            <strong>{skill.recommendedStar} 星</strong>
          </div>
          <div className="shikigami-detail-stat">
            <span>预计黑蛋投入</span>
            <strong>
              {formatBlackEggRange(skill.estimatedBlackEggsMin, skill.estimatedBlackEggsTarget)}
            </strong>
          </div>
        </div>
        <p className="shikigami-detail-note">{skill.summary}</p>
        {skill.multiCopyNote && (
          <p className="shikigami-detail-muted">多号 / 卡技能提示：{skill.multiCopyNote}</p>
        )}
      </section>

      {ownership !== null && (
        <section className="shikigami-detail-section" aria-label="当前账号持有与练度对比">
          <h3>当前账号练度对比</h3>
          <div className="shikigami-rec-ownership" data-status={ownership.status}>
            <span className="shikigami-rec-ownership-status">
              {isUnowned
                ? '当前账号未拥有该式神'
                : `${ownership.statusLabel}（当前持有 ${ownership.ownedCount} 只）`}
            </span>
            <span className="shikigami-rec-ownership-detail">{ownership.gapSummary}</span>
          </div>
          {isUnowned && ownership.everCollected === true && (
            <p className="shikigami-detail-muted">
              历史图鉴记录曾收录过该式神，但当前式神录未持有，请检查返魂或寄养状态。
            </p>
          )}
          {ownership.instances.length > 0 && (
            <div className="shikigami-detail-instances" aria-label="账号内持有实例列表">
              {ownership.instances.map((instance, index) => (
                <span
                  key={instance.heroUid ?? `instance-${index}`}
                  className="shikigami-detail-instance"
                >
                  第 {index + 1} 只：{instance.star !== null ? `${instance.star}星` : '星级未知'} ·{' '}
                  {instance.level !== null ? `${instance.level}级` : '等级未知'} · 技能{' '}
                  {instance.skillText ?? '未知'}
                </span>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="shikigami-detail-section" aria-label="分场景覆盖统计">
        <h3>分场景出场统计（覆盖 {item.categoryCount} 类副本）</h3>
        <div className="shikigami-detail-cat-bars">
          {item.categoryStats.map((stat) => (
            <ProgressBarBlock
              key={stat.categoryId}
              variant="surface"
              label={stat.categoryTitle}
              progressLabel={`${stat.categoryTitle}出场占比`}
              value={stat.count}
              max={stat.categoryTotal}
              statusText={`${stat.count} / ${stat.categoryTotal} 套（${(stat.rate * 100).toFixed(0)}%）`}
            />
          ))}
        </div>
      </section>

      <ShikigamiLineupList
        key={item.heroId}
        lineups={item.lineups}
        categoryStats={item.categoryStats}
      />
    </Dialog>
  );
}
