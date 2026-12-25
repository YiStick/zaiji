/** @file 整队配速顺序轴与成员管理横条：可视化 1~5 速头像、裸速/终速，并集成成员增删排序。 */
import { memo, useState } from 'react';
import { Button, IconButton } from '@zaiji/ui';
import { resolveShikigamiAvatar } from '../../../shared/catalog/shikigami-catalog';
import { AssetImage } from '../../../shared/components/AssetImage';
import { useNumberFormat } from '../../../shared/hooks/useNumberFormat';
import type { TeamDraftMember } from '../hooks/team-draft';
import { metrics } from '../model/config';
import type { TeamSearchOutcome } from '../model/team-search';

/** 配速轴输入契约。 */
interface TeamSpeedAxisProps {
  /** 可选整队标题（来自阵容交接或默认名称）。 */
  readonly lineupTitle?: string;
  /** 按配速/优先级排列的整队成员。 */
  readonly members: readonly TeamDraftMember[];
  /** 当前选中的成员编号及切换动作。 */
  readonly activeMemberId: string;
  readonly onSelectMember: (id: string) => void;
  /** 可选整队计算结果，用于展示求解后的真实最终速度。 */
  readonly outcome?: TeamSearchOutcome | null;
  /** 可选成员增删与调序动作（集成进顶部横栏，免去重复列表卡）。 */
  readonly onAdd?: () => void;
  readonly onRemove?: (id: string) => void;
  readonly onMove?: (id: string, delta: -1 | 1) => void;
}

/** 展示整队多成员配速顺序轴与行内成员管理操作。 */
export const TeamSpeedAxis = memo(function TeamSpeedAxis({
  lineupTitle,
  members,
  activeMemberId,
  onSelectMember,
  outcome = null,
  onAdd,
  onRemove,
  onMove,
}: TeamSpeedAxisProps) {
  const { formatNumber } = useNumberFormat();
  const [failedHeroIds, setFailedHeroIds] = useState<Record<string, boolean>>({});
  const resultMap = new Map(
    (outcome?.allocation.selected ?? []).map((item) => [item.profileId, item]),
  );

  return (
    <div className="sc-speed-axis-wrap" role="region" aria-label="整队配速顺序轴">
      <div className="sc-card-head sc-team-band-head">
        <div className="sc-team-band-title">
          <h2 className="sc-card-title">
            <span className="sc-card-kicker">01</span>整队配速轴与成员（{members.length}/5）
          </h2>
          {lineupTitle && <span className="sc-help">· {lineupTitle}</span>}
        </div>
        {onAdd && (
          <Button size="sm" variant="secondary" disabled={members.length >= 5} onClick={onAdd}>
            ＋ 添加式神
          </Button>
        )}
      </div>

      <div className="sc-speed-axis">
        {members.map((member, index) => {
          const solved = resultMap.get(member.id);
          const speedText = solved?.panel
            ? `终速 ${formatNumber(solved.panel.speed)}`
            : `裸速 ${formatNumber(member.base.speed)}`;
          const targetName =
            metrics.find((item) => item.key === member.metric)?.targetName ?? member.metric;
          const canImg = !!member.heroId && !failedHeroIds[member.heroId];
          const isActive = member.id === activeMemberId;

          return (
            <div key={member.id} className="sc-speed-slot">
              {index > 0 && (
                <span className="sc-speed-arrow" aria-hidden="true">
                  →
                </span>
              )}
              <div className={`sc-speed-node-box${isActive ? ' active' : ''}`}>
                <Button
                  variant="ghost"
                  size="auto"
                  className="sc-speed-node"
                  onClick={() => onSelectMember(member.id)}
                >
                  {canImg && member.heroId ? (
                    <AssetImage
                      className="sc-piece-icon"
                      src={resolveShikigamiAvatar(member.heroId)}
                      alt={`${member.heroName}头像`}
                      width={32}
                      height={32}
                      onError={() =>
                        setFailedHeroIds((prev) => ({ ...prev, [member.heroId!]: true }))
                      }
                    />
                  ) : (
                    <span className="sc-piece-icon sc-piece-icon-fallback" aria-hidden="true">
                      {index + 1}
                    </span>
                  )}
                  <div className="sc-speed-node-meta">
                    <strong>
                      {index + 1}速 · #{index + 1} {member.heroName}
                    </strong>
                    <small>
                      {targetName} · {speedText}
                      {member.note ? ` · ${member.note}` : ''}
                    </small>
                  </div>
                </Button>
                {(onMove || onRemove) && (
                  <div className="sc-team-member-actions">
                    {onMove && (
                      <>
                        <IconButton
                          size="xs"
                          shape="default"
                          className="sc-icon-btn"
                          label={`上移 ${member.heroName}`}
                          customIcon="↑"
                          disabled={index === 0}
                          onClick={() => onMove(member.id, -1)}
                        />
                        <IconButton
                          size="xs"
                          shape="default"
                          className="sc-icon-btn"
                          label={`下移 ${member.heroName}`}
                          customIcon="↓"
                          disabled={index === members.length - 1}
                          onClick={() => onMove(member.id, 1)}
                        />
                      </>
                    )}
                    {onRemove && (
                      <IconButton
                        size="xs"
                        shape="default"
                        className="sc-icon-btn"
                        label={`移除 ${member.heroName}`}
                        customIcon="×"
                        disabled={members.length <= 1}
                        onClick={() => onRemove(member.id)}
                      />
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});
