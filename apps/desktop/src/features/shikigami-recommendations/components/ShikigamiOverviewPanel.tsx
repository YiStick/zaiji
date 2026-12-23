/** @file 式神推荐顶部总览面板，展示统计口径、梯队分布与当前账号核心达标进度。 */
import { Badge, NoticeBanner, ProgressBarBlock, SectionHeader } from '@zaiji/ui';
import { SHIKIGAMI_TIER_META } from '../model/recommendation-types';
import type { ShikigamiRecommendationOverview } from '../model/recommendation-types';

/** 总览面板只消费聚合统计数据，账号读取与切换统一由顶栏角色区承接。 */
interface ShikigamiOverviewPanelProps {
  /** 全量推荐统计与可选的账号对比汇总。 */
  readonly overview: ShikigamiRecommendationOverview;
}

/**
 * 格式化核心梯队达标文案。
 * @param readyCount 核心梯队已达标人数。
 * @param ownedCount 核心梯队已持有人数。
 * @param totalCount 核心梯队总人数。
 * @returns 用于进度条右侧展示的状态文案。
 */
function formatCoreProgressStatus(
  readyCount: number,
  ownedCount: number,
  totalCount: number,
): string {
  return `${readyCount} / ${totalCount} 已达标 · 已持有 ${ownedCount} 位`;
}

/**
 * 渲染式神推荐总览卡片，同时清晰区分已读取与未读取账号两种状态。
 * @param props 全量推荐总览统计。
 * @returns 顶部统计与账号进度区块。
 */
export function ShikigamiOverviewPanel({ overview }: ShikigamiOverviewPanelProps) {
  /** accountSummary 仅在关联了有效式神快照时存在。 */
  const summary = overview.accountSummary;
  /** scopeDescription 如实说明已标注与仅含短码的阵容数量。 */
  const scopeDescription = `基于 ${overview.analyzedLineupCount} 套已标注成员的推荐阵容统计（目录共 ${overview.totalLineupCount} 套，另有 ${overview.unannotatedLineupCount} 套仅含阵容码未计入）。`;

  /** subTierText 汇总高频、场景补强与特定可选三个梯队数量。 */
  const subTierText = `场景补强 ${overview.tierCounts.situational} 位 · 特定可选 ${overview.tierCounts.niche} 位`;

  /** coreMeta 为核心必养梯队的文案元信息。 */
  const coreMeta = SHIKIGAMI_TIER_META.core;

  return (
    <section className="shikigami-rec-overview" aria-label="养成推荐总览">
      <SectionHeader title="养成优先级总览" description={scopeDescription} />

      <div className="shikigami-rec-overview-grid">
        <div className="shikigami-rec-metric">
          <span className="shikigami-rec-metric-label">统计覆盖式神</span>
          <strong className="shikigami-rec-metric-value">{overview.totalShikigamiCount} 位</strong>
          <span className="shikigami-rec-metric-sub">横跨御魂、契灵、日常、周常与寮战</span>
        </div>

        <div className="shikigami-rec-metric">
          <span className="shikigami-rec-metric-label">{coreMeta.label}</span>
          <strong className="shikigami-rec-metric-value">{overview.tierCounts.core} 位</strong>
          <span className="shikigami-rec-metric-sub">回归与新手最优先投入资源</span>
        </div>

        <div className="shikigami-rec-metric">
          <span className="shikigami-rec-metric-label">{SHIKIGAMI_TIER_META.high.label}</span>
          <strong className="shikigami-rec-metric-value">{overview.tierCounts.high} 位</strong>
          <span className="shikigami-rec-metric-sub">{subTierText}</span>
        </div>

        <div className="shikigami-rec-metric">
          <span className="shikigami-rec-metric-label">当前账号练度</span>
          <strong className="shikigami-rec-metric-value">
            {summary ? `${summary.ownedCount} / ${overview.totalShikigamiCount}` : '未读取'}
          </strong>
          <span className="shikigami-rec-metric-sub">
            {summary
              ? `已达满配 ${summary.readyCount} 位 · 待补强 ${summary.usableCount + summary.needsUpgradeCount} 位`
              : '未读取账号也可完整浏览榜单'}
          </span>
        </div>
      </div>

      <div className="shikigami-rec-account-box">
        {overview.accountLinked && summary ? (
          <>
            <ProgressBarBlock
              variant="plain"
              label="核心必养式神达标进度"
              progressLabel="核心必养式神达标进度"
              value={summary.coreReadyCount}
              max={summary.coreTotalCount}
              statusText={formatCoreProgressStatus(
                summary.coreReadyCount,
                summary.coreOwnedCount,
                summary.coreTotalCount,
              )}
            />
            <div className="shikigami-rec-account-pills" aria-label="全榜养成状态分布">
              <Badge tone="success">已达标 {summary.readyCount}</Badge>
              <Badge tone="warning">可用待满配 {summary.usableCount}</Badge>
              <Badge tone="danger">待培养 {summary.needsUpgradeCount}</Badge>
              <Badge tone="neutral">未拥有 {summary.unownedCount}</Badge>
            </div>
          </>
        ) : (
          <NoticeBanner tone="info">
            当前未读取账号，正展示全量推荐优先级与技能门槛；可通过右上角顶栏切换或读取角色以自动对比持有与练度缺口。
          </NoticeBanner>
        )}
      </div>
    </section>
  );
}
