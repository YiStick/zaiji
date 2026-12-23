/** @file 绑定当前角色快照与 v2 御魂规则方案生成 +15 报告，自动按账号缓存并在切页/重进时恢复。 */
import { Button, SectionHeader } from '@zaiji/ui';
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

  return (
    <section className="discard-workspace" aria-label="满级御魂清理">
      <div className="discard-panel">
        <SectionHeader
          title="+15 满级整理"
          description="按初始腿数、0~5 次有效强化命中与同款库存冗余分层筛选；方案占用、助势与极速/单属性 4 提升优先保护。"
          actions={
            <div className="discard-actions">
              <span className="discard-preset-pill">当前档位：{preset.name}</span>
              <Button
                size="sm"
                variant="primary"
                className="primary"
                onClick={analyze}
                disabled={!Array.isArray(snapshot.souls)}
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
          }
        />
        <p className="discard-help">
          仅分析 +15
          满级御魂，自动排除方案中御魂与独立极值保护；本工具仅输出核对清单，不会修改游戏内锁定或弃置状态。
        </p>
        {!Array.isArray(snapshot.souls) && (
          <p role="alert">
            御魂资料未读取。
            <Button size="sm" variant="secondary" className="outline" onClick={goToReading}>
              前往数据档案
            </Button>
          </p>
        )}
        {report && report.restored && !report.stale && (
          <p className="discard-help" role="status">
            已恢复上次整理结果{restoredTime ? ` · ${restoredTime}` : ''}
          </p>
        )}
        {report && report.stale && (
          <p role="status">
            快照或规则已变更，旧报告与选择已失效，可点击「确认规则并分析」重新分析。
          </p>
        )}
      </div>

      {report && (
        <DiscardReport
          key={report.version}
          snapshot={snapshot}
          rows={report.rows}
          summary={report.summary}
          preset={report.preset}
          initialSelectedIds={report.initialSelectedIds}
          initialManualKeptIds={report.initialManualKeptIds}
          initialFilters={report.initialFilters}
          onStateChange={handleReportStateChange}
        />
      )}
    </section>
  );
}
