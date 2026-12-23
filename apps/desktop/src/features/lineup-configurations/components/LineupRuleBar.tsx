/**
 * @file 共享底部可折叠「问题 N」实时规则体检栏：按严重度汇总并支持点击跳转高亮对应槽位。
 */
import { memo, useState } from 'react';
import { Button } from '@zaiji/ui';
import type { LineupRuleIssue } from '../model/lineup-types';

/** 实时规则体检栏入参。 */
interface LineupRuleBarProps {
  /** 当前档位的全部体检条目。 */
  readonly issues: readonly LineupRuleIssue[];
  /** 点击带槽位标识的告警条目后跳转到该槽位精调。 */
  readonly onJumpToSlot: (slotId: string) => void;
}

/**
 * 渲染可折叠的实时规则体检栏（问题 N）。
 * @param props 体检条目与跳转回调。
 * @returns 体检栏面板。
 */
export const LineupRuleBar = memo(function LineupRuleBar({
  issues,
  onJumpToSlot,
}: LineupRuleBarProps) {
  /** expanded 控制问题列表展开与收起，默认展开便于实时排查。 */
  const [expanded, setExpanded] = useState(true);
  /** 仅将 error 与 warning 计入待修复「问题 N」，info 作为兼容提示展示。 */
  const actionableIssues = issues.filter((item) => item.severity !== 'info');
  const infoIssues = issues.filter((item) => item.severity === 'info');

  return (
    <section className="lc-validation-panel" aria-label="实时规则体检栏">
      <div className="lc-validation-head">
        <div className="lc-validation-summary">
          {actionableIssues.length === 0 ? (
            <>
              <span className="lc-tag lc-tag--native lc-tabular">实时规则体检：问题 0</span>
              <span className="lc-panel-sub">
                供火来源、配速顺序、主输出暴击与套装结构全部正常。
              </span>
            </>
          ) : (
            <>
              <span className="lc-tag lc-tag--err lc-tabular">问题 {actionableIssues.length}</span>
              <span className="lc-panel-sub">点击下方条目可直接定位到对应槽位调整</span>
            </>
          )}
          {infoIssues.length > 0 && (
            <span className="lc-tag lc-tag--ext">{infoIssues[0].title}</span>
          )}
        </div>
        {issues.length > 0 && (
          <Button
            size="xs"
            variant="ghost"
            className="lc-btn lc-btn--sm lc-btn--ghost"
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? '收起明细' : `展开明细 (${issues.length})`}
          </Button>
        )}
      </div>
      {expanded && actionableIssues.length > 0 && (
        <div className="lc-issue-list">
          {actionableIssues.map((issue) => (
            <Button
              key={issue.id}
              size="xs"
              variant="ghost"
              title={issue.detail}
              className={`lc-issue-pill ${issue.severity === 'error' ? 'lc-issue-pill--err' : 'lc-issue-pill--warn'}`}
              onClick={() => {
                if (issue.slotId) onJumpToSlot(issue.slotId);
              }}
            >
              <span>{issue.severity === 'error' ? '错误' : '提示'}</span>
              <span>{issue.title}</span>
            </Button>
          ))}
        </div>
      )}
    </section>
  );
});
