/** @file 整队联合配装防抢占结果总览：展示计算进度、全员分配状态、零冲突核验、轮盘与 6 槽位明细。 */
import { memo, useMemo } from 'react';
import { Button, ProgressBarBlock } from '@zaiji/ui';
import type { TeamDraftMember } from '../hooks/team-draft';
import type { SearchResult } from '../model/search-types';
import type { CachedTeamMemberMeta } from '../model/team-result-cache';
import type { TeamSearchOutcome, TeamSearchProgress } from '../model/team-search';
import { CalculatorSoulPiece } from './CalculatorSoulPiece';
import { SolutionOverviewBar } from './SolutionOverviewBar';
import { TeamResultMemberTabs } from './TeamResultMemberTabs';

/** 整队结果面板契约。 */
export interface TeamResultPanelProps {
  /** 阵容标题与成员列表（可选缓存成员快照兜底，确保重进页面仍能展示完整成员信息）。 */
  readonly lineupTitle: string;
  readonly members: readonly TeamDraftMember[];
  readonly cachedMembers?: readonly CachedTeamMemberMeta[];
  /** 搜索中状态、实时进度与取消操作。 */
  readonly busy: boolean;
  readonly progress: TeamSearchProgress | null;
  readonly onCancel: () => void;
  /** 求解结果及当前展开查看的成员编号。 */
  readonly outcome: TeamSearchOutcome | null;
  readonly selectedResultId: string;
  readonly onSelectResultId: (id: string) => void;
}

/** 转换整队分配状态为中文标签。 */
function statusLabel(status: TeamSearchOutcome['allocation']['status']): string {
  if (status === 'optimal-in-pools') return '已找到候选池最优整队方案';
  if (status === 'feasible-in-pools') return '已找到可行整队方案（达到搜索预算）';
  if (status === 'no-solution-in-pools') return '当前条件或御魂冲突导致无解';
  if (status === 'budget-without-solution') return '达到搜索预算仍未找到无冲突解';
  return '整队参数或约束关系非法';
}

/** 转换进度阶段文案。 */
function phaseLabel(phase: TeamSearchProgress['phase']): string {
  if (phase === 'candidates') return '生成单成员候选池';
  if (phase === 'residual') return '冲突残余库存补搜';
  return '整队防抢占联合分配';
}

/** 展示整队防抢占联合配装结果与成员 6 槽位检视器。 */
export const TeamResultPanel = memo(function TeamResultPanel({
  lineupTitle,
  members,
  cachedMembers = [],
  busy,
  progress,
  onCancel,
  outcome,
  selectedResultId,
  onSelectResultId,
}: TeamResultPanelProps) {
  /** 优先采用整队求解完成当时锁定的 `cachedMembers`，防止后续编辑草稿将旧结果御魂张冠李戴到新式神名下。 */
  const memberMap = useMemo(() => {
    const map = new Map<string, Pick<TeamDraftMember, 'id' | 'heroId' | 'heroName' | 'metric'>>();
    for (const m of members) map.set(m.id, m);
    for (const m of cachedMembers) map.set(m.id, m);
    return map;
  }, [cachedMembers, members]);

  const activeEval = useMemo(() => {
    const list = outcome?.allocation.selected ?? [];
    return list.find((item) => item.profileId === selectedResultId) ?? list[0] ?? null;
  }, [outcome, selectedResultId]);

  const activeDraft = activeEval ? memberMap.get(activeEval.profileId) : undefined;
  const activeSearchResult: SearchResult | null =
    activeEval && activeEval.panel && activeEval.score !== null
      ? {
          pieces: activeEval.pieces,
          panel: activeEval.panel,
          value: activeEval.score,
        }
      : null;

  /** 校验全队所有已分配御魂 UID 无重复，向玩家透明呈现零冲突证明。 */
  const uniqueSoulCount = useMemo(() => {
    const uids = new Set<string>();
    for (const item of outcome?.allocation.selected ?? []) {
      for (const uid of item.uids) uids.add(uid);
    }
    return uids.size;
  }, [outcome]);

  return (
    <div className="sc-result-column" aria-label="整队联合配装结果">
      {busy && (
        <div className="sc-progress-strip">
          <ProgressBarBlock
            variant="plain"
            className="sc-progress-bar-box"
            label={
              progress
                ? `${phaseLabel(progress.phase)} · ${progress.memberName} (${progress.memberIndex + 1}/${progress.totalMembers})`
                : '正在启动整队联合配装线程…'
            }
            progressLabel="整队联合配装进度"
            value={progress?.phase === 'candidates' ? progress.memberIndex + 1 : undefined}
            max={progress?.phase === 'candidates' ? progress.totalMembers : undefined}
            statusText={
              progress
                ? `已访问 ${progress.visited.toLocaleString('zh-CN')} 个分支 · 已核验 ${progress.checked.toLocaleString('zh-CN')} 组`
                : '初始化中…'
            }
            detail="正在为各成员生成候选池并执行零冲突联合分配。"
          />
          <Button size="sm" variant="secondary" onClick={onCancel}>
            停止计算
          </Button>
        </div>
      )}

      {!outcome && !busy && (
        <section className="sc-empty-box">
          <h3>整队联合配装待命：{lineupTitle}</h3>
          <p>
            点击顶部「开始整队配装」，引擎将为每名成员生成独立候选池，并通过防抢占联合分配与跨成员配速约束一次性给出全队零冲突配装。
          </p>
        </section>
      )}

      {outcome && (
        <section className="sc-card sc-result-surface" aria-label="整队防抢占结果总览">
          <div className="sc-card-head">
            <div>
              <h2 className="sc-card-title">{statusLabel(outcome.allocation.status)}</h2>
              <p className="sc-help">
                {lineupTitle} · 联合访问 {outcome.allocation.visited.toLocaleString('zh-CN')} 节点
                {outcome.usedResidualExpansion ? ' · 已自动启用冲突残余库存补搜' : ''}
              </p>
            </div>
            {outcome.allocation.selected.length > 0 && (
              <span className="sc-crit-ok sc-num">
                零冲突已核验（共 {uniqueSoulCount} 件独立御魂）
              </span>
            )}
          </div>

          {outcome.allocation.selected.length > 0 ? (
            <>
              <TeamResultMemberTabs
                selected={outcome.allocation.selected}
                memberMap={memberMap}
                activeProfileId={activeEval?.profileId}
                onSelectResultId={onSelectResultId}
              />

              {activeSearchResult && activeDraft && (
                <>
                  <SolutionOverviewBar
                    result={activeSearchResult}
                    metric={activeDraft.metric}
                    ariaLabel={`${activeDraft.heroName} 最终面板`}
                  />
                  <div className="sc-piece-grid" aria-label={`${activeDraft.heroName} 六槽位明细`}>
                    {activeSearchResult.pieces.map((soul, index) => (
                      <CalculatorSoulPiece
                        key={String(soul.uid ?? index)}
                        soul={soul}
                        position={index + 1}
                      />
                    ))}
                  </div>
                </>
              )}
            </>
          ) : (
            <div className="sc-formula-bar">
              <strong>候选诊断：</strong>
              {outcome.memberSummaries
                .map((s) => `${s.name}（找到 ${s.candidateCount} 套候选）`)
                .join(' · ')}
            </div>
          )}

          {outcome.allocation.reasons.length > 0 && (
            <p className="sc-help">说明：{outcome.allocation.reasons.join('；')}</p>
          )}
        </section>
      )}
    </div>
  );
});
