/** @file 整队成员编辑器：支持成员列表增删排序，以及对当前选中成员精调式神/指标/套装/限制。 */
import { memo, useId } from 'react';
import { Button, Checkbox, ChoiceMenu, IconButton } from '@zaiji/ui';
import type { TeamDraftMember } from '../hooks/team-draft';
import { heroReferences } from '../model/hero-reference';
import { ExtraInputs } from './ExtraInputs';
import { RecipeInputs } from './RecipeInputs';
import { TargetInputs } from './TargetInputs';
import { TargetSelect } from './TargetSelect';

/** 全部可选式神下拉选项缓存。 */
const HERO_OPTIONS = heroReferences.map((item) => ({
  value: item.name,
  label: `${item.name}（${item.rarity}）`,
}));

/** 整队成员编辑器契约。 */
interface TeamMemberEditorProps {
  /** 全部成员列表与当前编辑成员。 */
  readonly members: readonly TeamDraftMember[];
  readonly activeMember: TeamDraftMember | null;
  readonly onSelect: (id: string) => void;
  readonly onAdd: () => void;
  readonly onRemove: (id: string) => void;
  readonly onMove: (id: string, delta: -1 | 1) => void;
  readonly onUpdate: (id: string, patch: Partial<TeamDraftMember>) => void;
}

/** 展示成员队列管理与当前选中成员的条件编辑。 */
export const TeamMemberEditor = memo(function TeamMemberEditor({
  members,
  activeMember,
  onSelect,
  onAdd,
  onRemove,
  onMove,
  onUpdate,
}: TeamMemberEditorProps) {
  const heroSelectId = useId();

  return (
    <>
      <section className="sc-card" aria-label="整队成员队列">
        <div className="sc-card-head">
          <h2 className="sc-card-title">
            <span className="sc-card-kicker">01</span>整队成员（{members.length}/5）
          </h2>
          <Button size="sm" variant="secondary" disabled={members.length >= 5} onClick={onAdd}>
            ＋ 添加式神
          </Button>
        </div>
        <div className="sc-team-member-list">
          {members.map((member, index) => (
            <div
              key={member.id}
              className={`sc-team-member-item${member.id === activeMember?.id ? ' active' : ''}`}
            >
              <Button
                variant="ghost"
                size="auto"
                className="sc-team-member-select"
                onClick={() => onSelect(member.id)}
              >
                <strong>
                  #{index + 1} {member.heroName}
                </strong>
                {member.note && <span className="sc-help">{member.note}</span>}
              </Button>
              <div className="sc-team-member-actions">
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
                <IconButton
                  size="xs"
                  shape="default"
                  className="sc-icon-btn"
                  label={`移除 ${member.heroName}`}
                  customIcon="×"
                  disabled={members.length <= 1}
                  onClick={() => onRemove(member.id)}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {activeMember && (
        <>
          <section className="sc-card" aria-label="当前成员式神设置">
            <div className="sc-card-head">
              <h2 className="sc-card-title">
                <span className="sc-card-kicker">02</span>当前编辑：{activeMember.heroName}
              </h2>
            </div>
            <div className="sc-field">
              <label htmlFor={heroSelectId}>选择成员式神</label>
              <ChoiceMenu
                id={heroSelectId}
                size="sm"
                ariaLabel="选择成员式神"
                value={activeMember.heroName}
                onChange={(heroName) => onUpdate(activeMember.id, { heroName })}
                options={HERO_OPTIONS}
              />
            </div>
            <div className="sc-check-grid">
              <Checkbox
                className="sc-check-item"
                checked={activeMember.sixStarOnly}
                onChange={(sixStarOnly) => onUpdate(activeMember.id, { sixStarOnly })}
                label="仅六星"
              />
              <Checkbox
                className="sc-check-item"
                checked={activeMember.maxLevel}
                onChange={(maxLevel) => onUpdate(activeMember.id, { maxLevel })}
                label="仅强化 +15"
              />
              <Checkbox
                className="sc-check-item"
                checked={activeMember.unequippedOnly}
                onChange={(unequippedOnly) => onUpdate(activeMember.id, { unequippedOnly })}
                label="仅未装备"
              />
            </div>
          </section>

          <TargetSelect
            metric={activeMember.metric}
            setMetric={(metric) => onUpdate(activeMember.id, { metric })}
            linked={false}
            setLinked={() => {}}
            damageBonusMode={activeMember.damageBonusMode}
            setDamageBonusMode={(damageBonusMode) => onUpdate(activeMember.id, { damageBonusMode })}
            kyokotsuOrbs={activeMember.kyokotsuOrbs}
            setKyokotsuOrbs={(kyokotsuOrbs) => onUpdate(activeMember.id, { kyokotsuOrbs })}
            kicker="03"
          />

          <RecipeInputs
            sets={activeMember.sets}
            setSets={(sets) => onUpdate(activeMember.id, { sets })}
            mainAttrs={activeMember.mainAttrs}
            setMainAttrs={(mainAttrs) => onUpdate(activeMember.id, { mainAttrs })}
            kicker="04"
          />

          <section className="sc-card" aria-label="成员属性限制与额外属性">
            <div className="sc-card-head">
              <h2 className="sc-card-title">
                <span className="sc-card-kicker">05</span>成员属性限制
              </h2>
            </div>
            <TargetInputs
              rules={activeMember.constraints}
              setRules={(constraints) => onUpdate(activeMember.id, { constraints })}
            />
            <ExtraInputs
              value={activeMember.extra}
              onChange={(extra) => onUpdate(activeMember.id, { extra })}
            />
          </section>
        </>
      )}
    </>
  );
});
