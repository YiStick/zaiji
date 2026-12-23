/** @file 「御魂分析」顶部导航与操作栏：复用 @zaiji/ui FilterChip、Button、Badge 与 NoticeBanner。 */
import { Badge, Button, FilterChip, NoticeBanner, UiIcon } from '@zaiji/ui';
import { NumberPrecisionControl } from '../../../shared/components/NumberPrecisionControl';
import type { SoulAnalysisDataHealth, SoulAnalysisTab } from '../hooks/useSoulAnalysisTypes';

/** 一级三板块页签顺序与展示名称。 */
const PRIMARY_TABS: ReadonlyArray<{ readonly id: SoulAnalysisTab; readonly label: string }> = [
  { id: 'speed', label: '一速御魂' },
  { id: 'pve', label: 'PVE 御魂' },
  { id: 'radar', label: '御魂雷达' },
];

/** 顶部工具栏入参。 */
export interface AnalysisHeaderBarProps {
  /** 当前激活的一级板块页签及切换回调。 */
  readonly activeTab: SoulAnalysisTab;
  readonly onSelectTab: (tab: SoulAnalysisTab) => void;
  /** 是否已有可展示的分析结果及当前是否正在后台计算。 */
  readonly hasReport: boolean;
  readonly busy: boolean;
  /** 本次结果是否来自上次缓存、完成时间戳与是否已过期需重算。 */
  readonly fromCache: boolean;
  readonly computedAt: number | null;
  readonly isStale: boolean;
  /** 手动触发分析与取消回调。 */
  readonly onStartAnalysis: () => void;
  /** 跨板块可推荐的高杠杆胚子数量及弹窗入口。 */
  readonly upgradeCount: number;
  readonly onOpenUpgrade: () => void;
  readonly onOpenShare: () => void;
  /** 公共分桶数据健康提示（分析完成后可用）。 */
  readonly dataHealth: SoulAnalysisDataHealth | null;
}

/** 格式化缓存分析时间戳。@param ts 毫秒时间戳。@returns 可读中文时间文本。 */
function formatComputedTime(ts: number): string {
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return '刚刚';
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** 渲染御魂分析一级页签与工具条。@param props 页签、缓存状态、分析按钮与数据健康摘要。@returns 顶栏区块。 */
export function AnalysisHeaderBar({
  activeTab,
  onSelectTab,
  hasReport,
  busy,
  fromCache,
  computedAt,
  isStale,
  onStartAnalysis,
  upgradeCount,
  onOpenUpgrade,
  onOpenShare,
  dataHealth,
}: AnalysisHeaderBarProps) {
  let actionLabel = '开始分析';
  if (busy) actionLabel = '分析中…';
  else if (hasReport) actionLabel = '重新分析';

  return (
    <section className="sa-panel sa-dialog-stack" aria-label="御魂分析导航与工具栏">
      <div className="sa-toolbar-row">
        <div className="sa-primary-tabs" role="group" aria-label="御魂分析板块切换">
          {PRIMARY_TABS.map((tab) => (
            <FilterChip
              key={tab.id}
              active={activeTab === tab.id}
              onToggle={() => onSelectTab(tab.id)}
            >
              {tab.label}
            </FilterChip>
          ))}
        </div>

        <div className="sa-pill-row">
          <Button
            size="sm"
            variant="primary"
            disabled={busy}
            loading={busy}
            leadingIcon={<UiIcon name="bolt" size="xs" />}
            onClick={onStartAnalysis}
          >
            {actionLabel}
          </Button>
          <NumberPrecisionControl />
          <Button size="sm" variant="secondary" disabled={!hasReport} onClick={onOpenUpgrade}>
            {`一键提升筛选 (${upgradeCount})`}
          </Button>
          <Button size="sm" variant="secondary" disabled={!hasReport} onClick={onOpenShare}>
            分享摘要预览
          </Button>
        </div>
      </div>

      {hasReport && computedAt !== null && (
        <div className="sa-pill-row sa-muted" role="status">
          <Badge tone={fromCache ? 'success' : 'info'}>
            {fromCache
              ? `上次分析缓存 · ${formatComputedTime(computedAt)}`
              : `本次分析完成 · ${formatComputedTime(computedAt)}`}
          </Badge>
          {dataHealth && (
            <span className="sa-num">
              {`六星 +15 共 ${dataHealth.sixStarMaxCount} 件 · 0~14 级胚子 ${dataHealth.embryoCount} 件`}
            </span>
          )}
          {dataHealth && dataHealth.excludedAssistCount > 0 && (
            <Badge tone="neutral">{`已排除助势 ${dataHealth.excludedAssistCount} 件`}</Badge>
          )}
          {dataHealth && dataHealth.missingRollsCount > 0 && (
            <Badge tone="warning">{`缺强化记录 ${dataHealth.missingRollsCount} 件`}</Badge>
          )}
          {dataHealth && dataHealth.missingInnateCount > 0 && (
            <Badge tone="warning">{`缺固有首领 ${dataHealth.missingInnateCount} 件`}</Badge>
          )}
        </div>
      )}

      {isStale && (
        <NoticeBanner
          tone="warning"
          action={
            <Button size="sm" variant="secondary" disabled={busy} onClick={onStartAnalysis}>
              立即重新分析
            </Button>
          }
        >
          当前角色快照或分析条件已变更，正在保留上次缓存结果，可点击「重新分析」更新。
        </NoticeBanner>
      )}
    </section>
  );
}
