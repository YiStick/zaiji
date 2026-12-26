/** @file 整队联合配装的成员草稿结构、默认构建、引擎请求转换与配速链生成。 */
import type { TeamRelation } from '../model/evaluation-types';
import { heroReferences, referencePanel } from '../model/hero-reference';
import { emptyBonus } from '../model/panel';
import type { PanelBonus, PanelStats } from '../model/panel';
import type { SetRule } from '../model/recipe-types';
import type { Constraint, DamageBonusMode, Metric } from '../model/search-types';
import { recommendedMainAttrs } from '../model/target-presets';
import type { TeamSearchMember } from '../model/team-search';
import { stampResolvedMemberForm } from './useTeamMemberPanels';

import { splitSetRulesForSearch } from './set-mode-helpers';

/** 整队编辑器中的单名式神配置草稿。 */
export interface TeamDraftMember {
  /** 稳定成员标识，供跨成员关系引用。 */
  id: string;
  /** 式神名称与可选图鉴编号。 */
  heroName: string;
  heroId?: string;
  /** 形态与裸面板。 */
  star: number;
  level: number;
  awake: 'awake' | 'unawakened' | 'none';
  base: PanelStats;
  /** 配装目标、套装、主属性、上下限、额外加成与开关。 */
  metric: Metric;
  sets: SetRule[];
  mainAttrs: Record<number, string[]>;
  constraints: Constraint[];
  extra: PanelBonus;
  maxLevel: boolean;
  sixStarOnly: boolean;
  unequippedOnly: boolean;
  damageBonusMode: DamageBonusMode;
  kyokotsuOrbs: number;
  floor?: number;
  requiredUids?: string[];
  note?: string;
  customBase?: boolean;
  resolvedFormKey?: string;
}

/** 按式神名查找官网默认六星面板，找不到时使用兜底面板。@param heroName 式神名。 */
export function resolveDefaultHeroData(heroName: string): {
  heroId?: string;
  awake: 'awake' | 'unawakened' | 'none';
  base: PanelStats;
} {
  const ref = heroReferences.find((item) => item.name === heroName);
  if (!ref) {
    return {
      awake: 'none',
      base: {
        attack: 3000,
        hp: 11000,
        defense: 400,
        speed: 110,
        crit: 0.1,
        critDamage: 1.5,
        effectHit: 0,
        effectResist: 0,
      },
    };
  }
  return {
    heroId: ref.id,
    awake: ref.canAwaken ? 'awake' : 'none',
    base: referencePanel(ref),
  };
}

/** 创建单名整队成员草稿。@param id 成员编号。@param heroName 式神名。@param metric 计算目标。 */
export function createTeamMemberDraft(
  id: string,
  heroName: string,
  metric: Metric = 'damage',
): TeamDraftMember {
  const info = resolveDefaultHeroData(heroName);
  const needsCrit = metric === 'damage' || metric === 'hpDamage' || metric === 'defenseDamage';
  return {
    id,
    heroName,
    heroId: info.heroId,
    star: 6,
    level: 40,
    awake: info.awake,
    base: info.base,
    metric,
    sets: [
      { id: '', count: 4, direction: '全部', anyInDirection: false },
      { id: '', count: 2, direction: '全部', anyInDirection: false },
    ],
    mainAttrs: recommendedMainAttrs(metric),
    constraints: needsCrit ? [{ metric: 'crit', min: 1, max: null }] : [],
    extra: { ...emptyBonus },
    maxLevel: true,
    sixStarOnly: false,
    unequippedOnly: false,
    damageBonusMode: 'panel',
    kyokotsuOrbs: 8,
  };
}

/** 构造默认双人起步草稿（1速辅助 + 2速输出）。@returns 初始成员列表。 */
export function createInitialTeamDraft(): TeamDraftMember[] {
  return [
    createTeamMemberDraft('slot-1', '千姬', 'speed'),
    createTeamMemberDraft('slot-2', '须佐之男', 'damage'),
  ];
}

/** 将整队草稿成员转换为引擎 TeamSearchMember。@param member 草稿成员。@param excludeInPlan 排除方案占用。 */
export function draftToTeamSearchMember(
  member: TeamDraftMember,
  excludeInPlan: boolean,
): TeamSearchMember {
  const { sets, setGroups } = splitSetRulesForSearch(member.sets);
  return {
    id: member.id,
    name: member.heroName,
    heroId: member.heroId,
    floor: member.floor,
    requiredUids: member.requiredUids,
    options: {
      base: member.base,
      extra: member.extra,
      metric: member.metric,
      constraints: member.constraints,
      sets,
      setGroups: setGroups.length > 0 ? setGroups : undefined,
      mainAttrs: member.mainAttrs,
      maxLevel: member.maxLevel,
      sixStarOnly: member.sixStarOnly,
      unequippedOnly: member.unequippedOnly,
      excludeInPlan,
      damageBonusMode: member.damageBonusMode,
      damageBonusOptions:
        member.damageBonusMode === 'with-set-bonus'
          ? { kyokotsuOrbs: member.kyokotsuOrbs }
          : undefined,
      limit: 500000,
      resultLimit: 15,
    },
  };
}

/** 按当前成员顺序生成严格递减的配速约束链。@param members 成员列表。 */
export function buildSpeedOrderRelations(members: readonly TeamDraftMember[]): TeamRelation[] {
  const relations: TeamRelation[] = [];
  for (let index = 0; index < members.length - 1; index++) {
    relations.push({
      left: members[index].id,
      leftStat: 'speed',
      right: members[index + 1].id,
      rightStat: 'speed',
      operator: 'gt',
      scale: 1,
      offset: 0,
    });
  }
  return relations;
}

/** 构造一条默认的速度严格大于跨成员约束。 */
export function createDefaultTeamRelation(left: string, right: string): TeamRelation {
  return {
    left,
    leftStat: 'speed',
    right,
    rightStat: 'speed',
    operator: 'gt',
    scale: 1,
    offset: 0,
  };
}

/** 局部更新单名整队成员草稿；切换式神名或形态时同步更新裸面板与待水合标记。 */
export function patchTeamDraftMember(
  item: TeamDraftMember,
  patch: Partial<TeamDraftMember>,
): TeamDraftMember {
  if (patch.base) return stampResolvedMemberForm({ ...item, ...patch, customBase: true });
  if (patch.heroName && patch.heroName !== item.heroName) {
    const info = resolveDefaultHeroData(patch.heroName);
    return stampResolvedMemberForm({
      ...item,
      ...patch,
      heroId: patch.heroId ?? info.heroId,
      awake: patch.awake ?? info.awake,
      base: info.base,
      customBase: false,
      resolvedFormKey: undefined,
    });
  }
  const formChanged =
    (patch.star !== undefined && patch.star !== item.star) ||
    (patch.level !== undefined && patch.level !== item.level) ||
    (patch.awake !== undefined && patch.awake !== item.awake);
  if (formChanged) {
    const info = resolveDefaultHeroData(item.heroName);
    return stampResolvedMemberForm({
      ...item,
      ...patch,
      base: info.base,
      customBase: false,
      resolvedFormKey: undefined,
    });
  }
  return { ...item, ...patch };
}
