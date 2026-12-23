/** @file 整队配速顺序轴：可视化展示 1~5 号位式神头像、计算目标与配速结果。 */
import { memo, useState } from 'react';
import { Button } from '@zaiji/ui';
import { AssetImage } from '../../../shared/components/AssetImage';
import { useNumberFormat } from '../../../shared/hooks/useNumberFormat';
import type { TeamDraftMember } from '../hooks/team-draft';
import { metrics } from '../model/config';
import type { TeamSearchOutcome } from '../model/team-search';

/** 配速轴输入契约。 */
interface TeamSpeedAxisProps {
  /** 按配速/优先级排列的整队成员。 */
  readonly members: readonly TeamDraftMember[];
  /** 当前选中的成员编号及切换动作。 */
  readonly activeMemberId: string;
  readonly onSelectMember: (id: string) => void;
  /** 可选整队计算结果，用于展示求解后的真实最终速度。 */
  readonly outcome: TeamSearchOutcome | null;
}

/** 展示整队多成员配速顺序轴。 */
export const TeamSpeedAxis = memo(function TeamSpeedAxis({
  members,
  activeMemberId,
  onSelectMember,
  outcome,
}: TeamSpeedAxisProps) {
  const { formatNumber } = useNumberFormat();
  const [failedHeroIds, setFailedHeroIds] = useState<Record<string, boolean>>({});
  const resultMap = new Map(
    (outcome?.allocation.selected ?? []).map((item) => [item.profileId, item]),
  );

  return (
    <div className="sc-speed-axis" role="region" aria-label="整队配速顺序轴">
      {members.map((member, index) => {
        const solved = resultMap.get(member.id);
        const speedText = solved?.panel
          ? `终速 ${formatNumber(solved.panel.speed)}`
          : `裸速 ${formatNumber(member.base.speed)}`;
        const targetName =
          metrics.find((item) => item.key === member.metric)?.targetName ?? member.metric;
        const canImg = !!member.heroId && !failedHeroIds[member.heroId];
        return (
          <div key={member.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {index > 0 && (
              <span className="sc-speed-arrow" aria-hidden="true">
                →
              </span>
            )}
            <Button
              variant="ghost"
              size="auto"
              className={`sc-speed-node${member.id === activeMemberId ? ' active' : ''}`}
              onClick={() => onSelectMember(member.id)}
            >
              {canImg && member.heroId ? (
                <AssetImage
                  className="sc-piece-icon"
                  src={`/assets/shikigami/${member.heroId}.png`}
                  alt={`${member.heroName}头像`}
                  width={32}
                  height={32}
                  onError={() => setFailedHeroIds((prev) => ({ ...prev, [member.heroId!]: true }))}
                />
              ) : (
                <span className="sc-piece-icon sc-piece-icon-fallback" aria-hidden="true">
                  {index + 1}
                </span>
              )}
              <div className="sc-speed-node-meta">
                <strong>
                  {index + 1}速 · {member.heroName}
                </strong>
                <small>
                  {targetName} · {speedText}
                </small>
              </div>
            </Button>
          </div>
        );
      })}
    </div>
  );
});
