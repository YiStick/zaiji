/** @file 整队联合配装结果的成员切换卡片栏，展示各成员目标得分、速度与暴击精度预警。 */
import { memo } from 'react';
import { Button } from '@zaiji/ui';
import { useNumberFormat } from '../../../shared/hooks/useNumberFormat';
import type { TeamDraftMember } from '../hooks/team-draft';
import { metrics } from '../model/config';
import { critPrecisionState } from '../model/panel';
import type { TeamSearchOutcome } from '../model/team-search';

/** 成员结果切换卡片栏入参。 */
interface TeamResultMemberTabsProps {
  /** 已分配的整队成员结果列表。 */
  readonly selected: TeamSearchOutcome['allocation']['selected'];
  /** 成员编号到展示摘要（草稿或缓存快照）的映射。 */
  readonly memberMap: ReadonlyMap<
    string,
    Pick<TeamDraftMember, 'id' | 'heroId' | 'heroName' | 'metric'>
  >;
  /** 当前选中的成员编号及切换回调。 */
  readonly activeProfileId: string | undefined;
  readonly onSelectResultId: (id: string) => void;
}

/** 渲染整队成员结果卡片切换栏。 */
export const TeamResultMemberTabs = memo(function TeamResultMemberTabs({
  selected,
  memberMap,
  activeProfileId,
  onSelectResultId,
}: TeamResultMemberTabsProps) {
  const { formatNumber } = useNumberFormat();

  return (
    <div className="sc-team-result-cards" role="tablist" aria-label="整队成员结果切换">
      {selected.map((entry, index) => {
        const draft = memberMap.get(entry.profileId);
        const metricDef = metrics.find((item) => item.key === (draft?.metric ?? 'damage'));
        const factor = metricDef?.percent ? 100 : 1;
        const score =
          entry.score === null
            ? '—'
            : `${formatNumber(entry.score * factor)}${metricDef?.percent ? '%' : ''}`;
        const isWarnCrit =
          entry.panel !== null && critPrecisionState(entry.panel.crit) === 'near-full-white-hit';
        const isActive = entry.profileId === activeProfileId;
        return (
          <Button
            key={entry.profileId}
            variant="ghost"
            size="auto"
            role="tab"
            aria-selected={isActive}
            className={`sc-team-result-card${isActive ? ' active' : ''}`}
            onClick={() => onSelectResultId(entry.profileId)}
          >
            <strong>
              {index + 1}速 · {draft?.heroName ?? entry.profileId}
            </strong>
            <small>
              {metricDef?.targetName ?? '目标'}：{score}
            </small>
            {entry.panel && (
              <small>
                速度 {formatNumber(entry.panel.speed)} · 暴击 {(entry.panel.crit * 100).toFixed(2)}%
              </small>
            )}
            {isWarnCrit && <small className="sc-delta-neg">⚠ 伪满暴预警</small>}
          </Button>
        );
      })}
    </div>
  );
});
