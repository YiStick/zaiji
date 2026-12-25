/** @file 按游戏原队伍名称和成员顺序组合共享成员卡，业务装备交互由本功能负责。 */
import { LineupMemberCard, LineupMemberGrid } from '@zaiji/game-assets';
import type { TeamPreset } from '../../../shared/types/team-preset-types';
import type { PresetMember } from '../model/preset-members';
import { PresetEquipment } from './PresetEquipment';
import { PresetHunling } from './PresetHunling';

/** 单支游戏队伍与同一账号快照的展示契约。 */
interface TeamPresetCardProps {
  /** 游戏原始预设、分组名与同次快照已关联的成员。 */
  readonly team: TeamPreset;
  readonly groupName: string | null;
  readonly members: readonly PresetMember[];
}

/** 组合一支队伍。@param props 原始预设与账号快照。@returns 保持角色实例关系的成员卡片。 */
export function TeamPresetCard({ team, groupName, members }: TeamPresetCardProps) {
  return (
    <section className="team-preset-card" aria-label={team.name || '未命名队伍'}>
      <header className="team-preset-card-heading">
        <h2>{team.name || '未命名队伍'}</h2>
        {groupName !== null && <span>{groupName}</span>}
      </header>
      <LineupMemberGrid label={`${team.name}的成员`} columns={6} density="compact">
        {members.map((member) => (
          <LineupMemberCard
            key={member.key}
            name={member.name}
            avatar={member.avatar}
            avatarKind={member.role === 'onmyoji' ? 'onmyoji' : 'shikigami'}
            density="compact"
            action={member.action}
            skills={member.skills}
            loadout={
              member.role === 'onmyoji' ? (
                <PresetHunling hunling={member.hunling} />
              ) : (
                <PresetEquipment member={member} />
              )
            }
            speed={
              member.hero
                ? member.role === 'onmyoji'
                  ? `等级 ${member.hero.level ?? '—'}`
                  : `等级 ${member.hero.level ?? '—'} · ${member.hero.star ?? '—'} 星`
                : '实例资料未读取'
            }
          />
        ))}
      </LineupMemberGrid>
    </section>
  );
}
