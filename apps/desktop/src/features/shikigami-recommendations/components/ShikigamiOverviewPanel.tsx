/** @file 式神推荐顶部总览面板，展示统计口径、梯队分布与当前账号核心达标进度，严格区分诚实四态。 */
import { Badge, NoticeBanner, ProgressBarBlock, SectionHeader } from '@zaiji/ui';
import { SHIKIGAMI_TIER_META } from '../model/recommendation-types';
import type { ShikigamiRecommendationOverview } from '../model/recommendation-types';

/** 总览面板只消费聚合统计数据，账号读取与切换统一由顶栏角色区承接。 */
interface ShikigamiOverviewPanelProps {
  /** 全量推荐统计与可选的账号对比汇总。 */
  readonly overview: ShikigamiRecommendationOverview;
}

/**
 * 格式化核心梯队达标与持有计数文案。
 * @param readyCount 核心梯队已达标式神数。
 * @param ownedCount 核心梯队已持有式神数。
 * @param totalCount 核心梯队总式神数。
 * @returns 用于进度条状态区的可读文本。
 */
function formatCoreProgressStatus(
  readyCount: number,
  ownedCount: number,
  totalCount: number,
): string {
  return `${readyCount} / ${totalCount} 已达标 · 已持有 ${ownedCount} 位`;
}

/**
 * 渲染式神推荐总览卡片，诚实区分「式神域读取失败」「局部未读取」「未选账号」与「已读取（含 0 持有）」四态。
 * @param props 全量推荐总览统计。
 * @returns 顶部统计与账号进度区块。
 */
export function ShikigamiOverviewPanel({ overview }: ShikigamiOverviewPanelProps) {
  const summary = overview.accountSummary;
  const readError = overview.heroesReadError ?? null;
  const scopeDescription = `基于 ${overview.analyzedLineupCount} 套已标注成员的推荐阵容统计（目录共 ${overview.totalLineupCount} 套，另有 ${overview.unannotatedLineupCount} 套仅含阵容码未计入）。`;
  const subTierText = `场景补强 ${overview.tierCounts.situational} 位 · 特定可选 ${overview.tierCounts.niche} 位`;
  const coreMeta = SHIKIGAMI_TIER_META.core;

  const accountMetricValue = readError
    ? '读取失败'
    : summary
      ? `${summary.ownedCount} / ${overview.totalShikigamiCount}`
      : '未读取';
  const accountMetricSub = readError
    ? '式神列表采集异常，请重新读取账号'
    : summary
      ? `已达满配 ${summary.readyCount} 位 · 待补强 ${summary.usableCount + summary.needsUpgradeCount} 位`
      : overview.heroesUnreadInSnapshot
        ? '当前角色快照尚未同步式神列表'
        : '未读取账号也可完整浏览榜单';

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
          <strong className="shikigami-rec-metric-value">{accountMetricValue}</strong>
          <span className="shikigami-rec-metric-sub">{accountMetricSub}</span>
        </div>
      </div>

      <div className="shikigami-rec-account-box">
        {readError ? (
          <NoticeBanner tone="danger">
            当前账号式神列表读取失败（{readError}
            ），暂不展示持有与练度缺口对比；请在「数据档案」重新读取角色后再试。
          </NoticeBanner>
        ) : overview.accountLinked && summary ? (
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
        ) : overview.heroesUnreadInSnapshot ? (
          <NoticeBanner tone="info">
            当前角色快照尚未读取式神列表（未读取），正展示全量推荐优先级；可在「数据档案」勾选式神后同步对比。
          </NoticeBanner>
        ) : (
          <NoticeBanner tone="info">
            当前未读取账号，正展示全量推荐优先级与技能门槛；可通过右上角顶栏切换或读取角色以自动对比持有与练度缺口。
          </NoticeBanner>
        )}
      </div>
    </section>
  );
}
