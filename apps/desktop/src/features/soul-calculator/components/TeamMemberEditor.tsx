/** @file 整队成员工作台编辑器：顶部横通栏配速轴+当前成员设置，下方三列配置目标、套装与限制/跨成员关系。 */
import { memo, useId, type ReactNode } from 'react';
import { SoulFilterSwitches } from '@zaiji/game-assets';
import { ChoiceMenu, WorkbenchGrid } from '@zaiji/ui';
import { useNumberFormat } from '../../../shared/hooks/useNumberFormat';
import type { TeamDraftMember } from '../hooks/team-draft';
import type { TeamSearchOutcome } from '../model/team-search';
import { AdvancedCard } from './AdvancedCard';
import { buildHeroChoiceOptions } from './HeroChoiceOptions';
import { RecipeInputs } from './RecipeInputs';
import { TargetSelect } from './TargetSelect';
import { TeamSpeedAxis } from './TeamSpeedAxis';

/** 全部可选式神下拉选项缓存（含置顶默认式神、品级分组与式神头像）。 */
const HERO_OPTIONS = buildHeroChoiceOptions({ rarity: '全部', includeManual: false });

/** 整队成员编辑器契约。 */
interface TeamMemberEditorProps {
  /** 可选整队阵容标题与最新整队求解结果（用于顶栏配速轴回显终速）。 */
  readonly lineupTitle?: string;
  readonly outcome?: TeamSearchOutcome | null;
  /** 全部成员列表与当前编辑成员。 */
  readonly members: readonly TeamDraftMember[];
  readonly activeMember: TeamDraftMember | null;
  readonly onSelect: (id: string) => void;
  readonly onAdd: () => void;
  readonly onRemove: (id: string) => void;
  readonly onMove: (id: string, delta: -1 | 1) => void;
  readonly onUpdate: (id: string, patch: Partial<TeamDraftMember>) => void;
  /** 可选第 3 列下方挂载的跨成员约束与全局过滤面板。 */
  readonly relationSlot?: ReactNode;
}

/** 展示顶部配速轴/成员栏与下方三列成员精调工作台。 */
export const TeamMemberEditor = memo(function TeamMemberEditor({
  lineupTitle,
  outcome = null,
  members,
  activeMember,
  onSelect,
  onAdd,
  onRemove,
  onMove,
  onUpdate,
  relationSlot,
}: TeamMemberEditorProps) {
  const heroSelectId = useId();
  const { formatNumber } = useNumberFormat();
  const activeIndex = activeMember ? members.findIndex((item) => item.id === activeMember.id) : -1;

  const headerBand = (
    <section className="sc-card sc-team-band" aria-label="整队成员队列">
      <TeamSpeedAxis
        lineupTitle={lineupTitle}
        members={members}
        activeMemberId={activeMember?.id ?? ''}
        onSelectMember={onSelect}
        outcome={outcome}
        onAdd={onAdd}
        onRemove={onRemove}
        onMove={onMove}
      />

      {activeMember && (
        <div className="sc-team-active-bar" role="region" aria-label="当前成员式神设置">
          <div className="sc-team-active-hero">
            <span className="sc-team-active-tag">
              当前编辑 #{activeIndex + 1}：{activeMember.heroName}
            </span>
            <div className="sc-field sc-team-hero-select">
              <label htmlFor={heroSelectId}>选择成员式神</label>
              <ChoiceMenu
                id={heroSelectId}
                size="sm"
                fullWidth
                searchable
                searchPlaceholder="输入式神名称搜索…"
                ariaLabel="选择成员式神"
                value={activeMember.heroName}
                onChange={(heroName) => onUpdate(activeMember.id, { heroName })}
                options={HERO_OPTIONS}
              />
            </div>
          </div>

          <SoulFilterSwitches
            className="sc-team-member-filters"
            columns={3}
            sixStarOnly={activeMember.sixStarOnly}
            onSixStarOnlyChange={(sixStarOnly) => onUpdate(activeMember.id, { sixStarOnly })}
            maxLevel={activeMember.maxLevel}
            onMaxLevelChange={(maxLevel) => onUpdate(activeMember.id, { maxLevel })}
            unequippedOnly={activeMember.unequippedOnly}
            onUnequippedOnlyChange={(unequippedOnly) =>
              onUpdate(activeMember.id, { unequippedOnly })
            }
          />

          <div className="sc-team-base-summary sc-num" aria-label="当前成员官方面板摘要">
            <span>速 {formatNumber(activeMember.base.speed)}</span>
            <span>攻 {formatNumber(activeMember.base.attack)}</span>
            <span>暴 {formatNumber(activeMember.base.crit * 100)}%</span>
            <span>暴伤 {formatNumber(activeMember.base.critDamage * 100)}%</span>
          </div>
        </div>
      )}
    </section>
  );

  return (
    <WorkbenchGrid
      className="sc-workbench-layout"
      headerBand={headerBand}
      columns="weighted-3"
      ariaLabel="整队联合配装配置工作台"
    >
      {activeMember ? (
        <>
          <TargetSelect
            metric={activeMember.metric}
            setMetric={(metric) => onUpdate(activeMember.id, { metric })}
            linked={false}
            setLinked={() => {}}
            damageBonusMode={activeMember.damageBonusMode}
            setDamageBonusMode={(damageBonusMode) => onUpdate(activeMember.id, { damageBonusMode })}
            kyokotsuOrbs={activeMember.kyokotsuOrbs}
            setKyokotsuOrbs={(kyokotsuOrbs) => onUpdate(activeMember.id, { kyokotsuOrbs })}
            kicker="02"
            title="计算目标与口径"
          />

          <RecipeInputs
            sets={activeMember.sets}
            setSets={(sets) => onUpdate(activeMember.id, { sets })}
            mainAttrs={activeMember.mainAttrs}
            setMainAttrs={(mainAttrs) => onUpdate(activeMember.id, { mainAttrs })}
            kicker="03"
          />

          <div className="sc-col-stack">
            <AdvancedCard
              rules={activeMember.constraints}
              setRules={(constraints) => onUpdate(activeMember.id, { constraints })}
              extra={activeMember.extra}
              setExtra={(extra) => onUpdate(activeMember.id, { extra })}
              kicker="04"
              title="成员属性限制与额外属性"
              ariaLabel="成员属性限制与额外属性"
            />
            {relationSlot}
          </div>
        </>
      ) : (
        (relationSlot ?? null)
      )}
    </WorkbenchGrid>
  );
});
