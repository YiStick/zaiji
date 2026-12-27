/** @file 绑定当前角色快照与 v2 御魂规则方案生成 +15 报告，顶栏与报告合卡紧凑呈现并自动缓存恢复。 */
import { Button, HelpTooltip, NoticeBanner } from '@zaiji/ui';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { useFullLevelReviewState } from '../hooks/useFullLevelReviewState';
import { defaultRulePresetsStore } from '../model/rule-preset-builtins';
import { DEFAULT_RULE_PRESET_ID, type SoulRulePreset } from '../model/rule-preset-types';
import { DiscardReport } from './DiscardReport';
import '../styles/full-level-v2.css';

/** 未显式传入方案时的稳定默认预设（中练度 · 均衡推荐）。 */
const fallbackPreset = (() => {
  const store = defaultRulePresetsStore();
  return store.presets.find((item) => item.id === DEFAULT_RULE_PRESET_ID) ?? store.presets[0];
})();

/** 口径与安全边界提示文案，收进顶部问号浮层以释放首屏空间。 */
const FULL_LEVEL_POLICY_LINES = [
  '按初始腿数、0~5 次有效强化命中与同款库存冗余分层筛选；任意御魂强化到速度均计为有效属性（不判歪），方案占用、助势与极速/单属性 4 提升优先保护。',
  '仅分析 +15 满级御魂，自动排除方案中御魂与独立极值保护；本工具仅输出核对清单，不会修改游戏内锁定或弃置状态。',
] as const;

/** FullLevelReview 的输入与交互契约。 */
interface FullLevelReviewProps {
  readonly snapshot: AccountSnapshot;
  readonly goToReading: () => void;
  readonly onRereadCurrentRole?: () => void;
  readonly preset?: SoulRulePreset;
  readonly onOpenRules?: () => void;
}

/**
 * +15 满级整理入口：按当前练度档位与 78 套式神流派分析库存，切页返回自动恢复上次结果。
 * 分析后操作栏与统计筛选合入同一张紧凑控制卡，让首屏直接呈现御魂卡片。
 * @param props 角色快照、当前规则方案、原地重读与跳转回调。
 * @returns 满级分析工作区。
 */
export function FullLevelReview({
  snapshot,
  goToReading,
  onRereadCurrentRole,
  preset = fallbackPreset,
  onOpenRules,
}: FullLevelReviewProps) {
  const { report, isFresh, restoredTime, analyze, handleReportStateChange } =
    useFullLevelReviewState(snapshot, preset);
  const soulsReadError = snapshot.errors?.souls;
  const missingSouls = Boolean(soulsReadError) || !Array.isArray(snapshot.souls);

  const reviewBar = (
    <div className="discard-review-head">
      <div className="discard-review-bar">
        <div className="discard-review-meta">
          <span className="discard-preset-pill">当前档位：{preset.name}</span>
          {report && report.restored && !report.stale && (
            <span className="discard-meta" role="status">
              已恢复上次整理结果{restoredTime ? ` · ${restoredTime}` : ''}
            </span>
          )}
          <HelpTooltip
            label="查看 +15 满级整理口径说明"
            title="+15 满级整理口径"
            placement="bottom"
            lines={FULL_LEVEL_POLICY_LINES}
          />
        </div>
        <div className="discard-actions">
          <Button
            size="sm"
            variant="primary"
            className="primary"
            onClick={analyze}
            disabled={missingSouls}
          >
            {isFresh ? '重新分析' : '确认规则并分析'}
          </Button>
          {onOpenRules && (
            <Button size="sm" variant="secondary" className="outline" onClick={onOpenRules}>
              调整规则
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            className="outline"
            onClick={onRereadCurrentRole ?? goToReading}
          >
            重新读取角色
          </Button>
        </div>
      </div>

      {soulsReadError ? (
        <NoticeBanner
          tone="danger"
          action={
            <Button size="sm" variant="secondary" className="outline" onClick={goToReading}>
              前往数据档案
            </Button>
          }
        >
          读取失败：{soulsReadError}
        </NoticeBanner>
      ) : (
        !Array.isArray(snapshot.souls) && (
          <NoticeBanner
            tone="danger"
            action={
              <Button size="sm" variant="secondary" className="outline" onClick={goToReading}>
                前往数据档案
              </Button>
            }
          >
            御魂资料未读取。
          </NoticeBanner>
        )
      )}

      {report && report.stale && (
        <NoticeBanner tone="warning">
          快照或规则已变更，旧报告与选择已失效，可点击「确认规则并分析」重新分析。
        </NoticeBanner>
      )}
    </div>
  );

  return (
    <section className="discard-workspace" aria-label="满级御魂清理">
      {report ? (
        <DiscardReport
          key={report.version}
          snapshot={snapshot}
          rows={report.rows}
          summary={report.summary}
          preset={report.preset}
          headerBar={reviewBar}
          initialSelectedIds={report.initialSelectedIds}
          initialManualKeptIds={report.initialManualKeptIds}
          initialFilters={report.initialFilters}
          onStateChange={handleReportStateChange}
        />
      ) : (
        <div className="discard-panel discard-control-panel">
          {reviewBar}
          <p className="discard-help discard-intro-hint">
            本页列出未达到当前规则方案保留线的御魂（仅分析 +15
            满级），自动排除方案中御魂与独立极值保护；本工具仅输出核对清单，不会修改游戏内锁定或弃置状态。
          </p>
        </div>
      )}
    </section>
  );
}
