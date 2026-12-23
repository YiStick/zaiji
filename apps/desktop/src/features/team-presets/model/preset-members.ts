/** @file 按预设具体实例关联成员、行动策略、当前技能等级及预设御魂，不回退当前装备。 */
import { shikigamiCatalog } from '../../../shared/catalog/shikigami-catalog';
import type {
  AccountSnapshot,
  HunlingRecord,
  SoulRecord,
} from '../../../shared/types/account-types';
import type { CharacterRecord } from '../../../shared/types/character-types';
import type { PresetLoadout, TeamPreset } from '../../../shared/types/team-preset-types';
import { presetActionLabel } from './preset-actions';
import { resolvePresetHunling, type PresetHunling } from './preset-hunling';

/** 六位角色已有本地头像，编号与现有角色资料一致。 */
const roleAvatarIds = new Set(['10', '11', '12', '13', '15', '16']);

/** 一张成员卡的真实数据，缺失记录仍保留原位置。 */
export interface PresetMember {
  /** 成员稳定位置、原实例编号与角色类别。 */
  readonly key: string;
  readonly uid: string | null;
  readonly role: 'onmyoji' | 'hero';
  /** 当前实例及名称、头像。 */
  readonly hero: CharacterRecord | null;
  readonly name: string;
  readonly avatar: string | null;
  /** 当前技能等级文字；不使用攻略建议等级。 */
  readonly skills: string;
  /** 队伍预设保存的技能行动，未配置时为妖术。 */
  readonly action: string;
  /** 仅预设绑定的装备记录及成功关联到库存的御魂。 */
  readonly loadout: PresetLoadout | null;
  readonly souls: readonly SoulRecord[];
  /** 预设引用的御魂已不在当前库存中的数量。 */
  readonly missingSouls: number;
  /** 阴阳师展示预设契灵；式神不使用契灵栏位。 */
  readonly hunling: PresetHunling | null;
}

/** 按当前实例技能顺序显示等级。@param hero 当前式神实例。@returns 真实等级或明确缺失状态。 */
export function currentSkillLevels(hero: CharacterRecord | null): string {
  if (!hero || !Array.isArray(hero.skills)) return '技能等级未读取';
  /** skills 为当前选择技能；没有顺序字段的旧快照沿用原始技能顺序。 */
  const skills = hero.selectedSkillIds?.length
    ? hero.selectedSkillIds.map((id) =>
        hero.skills?.find((skill) => String(skill.skill_id ?? skill.id) === String(id)),
      )
    : hero.skills;
  if (!skills.length) return '无技能';
  return `技能 ${skills
    .map((skill) => {
      /** level 只接受正整数，不将非法或缺失等级补成一级。 */
      const level = skill?.level;
      return typeof level === 'number' && Number.isInteger(level) && level > 0 ? level : '—';
    })
    .join('/')}`;
}

/** 建立同一次快照的成员关联器。@param snapshot 当前账号库存。@returns 可供多支队伍复用的实例关联函数，不缓存其他角色。 */
export function createPresetMemberResolver(
  snapshot: AccountSnapshot,
): (team: TeamPreset) => PresetMember[] {
  /** heroes、souls 在本次快照内只索引一次，避免每张卡片重扫全部库存。 */
  const heroes = new Map(
    (snapshot.heroes ?? []).map((hero) => [String(hero.heroUid ?? hero.uid), hero]),
  );
  const souls = new Map((snapshot.souls ?? []).map((soul) => [String(soul.uid), soul]));
  /** hunlings 缺失保留未读取状态，空数组表示真实空库存。 */
  const hunlings = Array.isArray(snapshot.hunlings)
    ? new Map(snapshot.hunlings.map((hunling) => [String(hunling.uid), hunling]))
    : null;
  return (team) => resolvePresetMembers(team, heroes, souls, hunlings);
}

/** 关联预设成员。@param team 游戏队伍。@param heroes 当前快照式神索引。@param souls 当前快照御魂索引。@param hunlings 当前契灵库存或未读取状态。@returns 保持游戏顺序的成员卡资料。 */
function resolvePresetMembers(
  team: TeamPreset,
  heroes: ReadonlyMap<string, CharacterRecord>,
  souls: ReadonlyMap<string, SoulRecord>,
  hunlings: ReadonlyMap<string, HunlingRecord> | null,
): PresetMember[] {
  /** slots 中阴阳师占首位，随后保留式神空位及顺序。 */
  const slots: Array<{ uid: string | null; role: PresetMember['role'] }> = [
    { uid: team.onmyojiUid, role: 'onmyoji' },
    ...team.heroUids.map((uid) => ({ uid, role: 'hero' as const })),
  ];
  return slots.map(({ uid, role }, index) => {
    /** hero 是当前具体实例；catalog 只用于名称和头像，不用于补造技能或装备。 */
    const hero = uid ? (heroes.get(uid) ?? null) : null;
    const catalog = hero ? shikigamiCatalog[String(hero.heroId)] : null;
    const savedLoadout: PresetLoadout | null =
      role === 'onmyoji' ? null : uid ? (team.loadouts[uid] ?? null) : { source: 'none', uids: [] };
    /** 旧快照 current 代表当时未绑定预设，按新规则丢弃其当前装备编号。 */
    const loadout: PresetLoadout | null =
      savedLoadout?.source === 'current' ? { source: 'none', uids: [] } : savedLoadout;
    const equipped = (loadout?.uids ?? []).filter((id): id is string => id !== null);
    const matched = equipped.flatMap((id) => (souls.has(id) ? [souls.get(id)!] : []));
    return {
      key: `${team.id}:${role}:${index}`,
      uid,
      role,
      hero,
      name: catalog?.name ?? hero?.name ?? (uid ? '成员资料未读取' : '未设置'),
      avatar:
        catalog?.avatar ??
        (hero && roleAvatarIds.has(String(hero.heroId))
          ? `/assets/roles/${hero.heroId}.png`
          : null),
      skills: currentSkillLevels(hero),
      action: presetActionLabel(index === 0 ? team.onmyojiAiSkill : team.heroAiSkills?.[index - 1]),
      loadout,
      souls: matched,
      missingSouls: equipped.length - matched.length,
      hunling: role === 'onmyoji' ? resolvePresetHunling(team, hunlings) : null,
    };
  });
}
