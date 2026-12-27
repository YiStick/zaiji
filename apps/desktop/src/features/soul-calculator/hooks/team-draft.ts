/** @file 整队联合配装的成员草稿结构、默认构建、引擎请求转换与配速链生成。 */
import type { TeamRelation } from '../model/evaluation-types';
import { referencePanel } from '../model/hero-reference';
import { emptyBonus, type PanelBonus, type PanelStats } from '../model/panel';
import type { SetRule } from '../model/recipe-types';
import type { Constraint, DamageBonusMode, Metric } from '../model/search-types';
import { resolveKyokotsuOrbs } from '../model/set-damage-bonus';
import { recommendedMainAttrs } from '../model/target-presets';
import type { TeamSearchMember } from '../model/team-search';
import { splitSetRulesForSearch } from './set-mode-helpers';
import {
  findTeamHeroReference,
  normalizeTeamMemberForm,
  stampResolvedMemberForm,
} from './useTeamMemberPanels';

/** 整队编辑器中的单名式神配置草稿。 */
export interface TeamDraftMember {
  /** 稳定成员标识、式神名称、可选图鉴编号、形态与裸面板。 */
  id: string;
  heroName: string;
  heroId?: string;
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
  panelLoadError?: string;
}

const FALLBACK_BASE: PanelStats = {
  attack: 3000,
  hp: 11000,
  defense: 400,
  speed: 110,
  crit: 0.1,
  critDamage: 1.5,
  effectHit: 0,
  effectResist: 0,
};

/** 按式神编号或名称查找官网默认六星面板，找不到时使用兜底面板。 */
export function resolveDefaultHeroData(heroName: string, heroId?: string) {
  const ref = findTeamHeroReference(heroId, heroName);
  return ref
    ? {
        heroId: ref.id,
        awake: (ref.canAwaken ? 'awake' : 'none') as TeamDraftMember['awake'],
        base: referencePanel(ref),
      }
    : { awake: 'none' as const, base: FALLBACK_BASE };
}

/** 创建单名整队成员草稿。 */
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
    kyokotsuOrbs: resolveKyokotsuOrbs(),
  };
}

/** 构造默认双人起步草稿（1速辅助 + 2速输出）。 */
export function createInitialTeamDraft(): TeamDraftMember[] {
  return [
    createTeamMemberDraft('slot-1', '千姬', 'speed'),
    createTeamMemberDraft('slot-2', '须佐之男', 'damage'),
  ];
}

/** 将整队草稿成员转换为引擎 TeamSearchMember。 */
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
          ? { kyokotsuOrbs: resolveKyokotsuOrbs({ kyokotsuOrbs: member.kyokotsuOrbs }) }
          : undefined,
      limit: 500000,
      resultLimit: 15,
    },
  };
}

/** 按当前成员顺序生成严格递减的配速约束链。 */
export function buildSpeedOrderRelations(members: readonly TeamDraftMember[]): TeamRelation[] {
  return members.slice(0, -1).map((m, idx) => createDefaultTeamRelation(m.id, members[idx + 1].id));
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

/** 局部更新单名整队成员草稿；切换式神或星级/等级/觉醒形态时同步归一化觉醒态并刷新待水合标记。 */
export function patchTeamDraftMember(
  item: TeamDraftMember,
  patch: Partial<TeamDraftMember>,
): TeamDraftMember {
  const heroChanged =
    (patch.heroName !== undefined && patch.heroName !== item.heroName) ||
    (patch.heroId !== undefined && patch.heroId !== item.heroId);
  const formChanged =
    (patch.star !== undefined && patch.star !== item.star) ||
    (patch.level !== undefined && patch.level !== item.level) ||
    (patch.awake !== undefined && patch.awake !== item.awake);
  if (!heroChanged && !formChanged) {
    return patch.base
      ? stampResolvedMemberForm({ ...item, ...patch, customBase: true, panelLoadError: undefined })
      : { ...item, ...patch };
  }
  const nextName = patch.heroName ?? item.heroName;
  const lookupId = heroChanged ? patch.heroId : (patch.heroId ?? item.heroId);
  const ref = findTeamHeroReference(lookupId, nextName);
  const info = resolveDefaultHeroData(nextName, lookupId);
  const form = normalizeTeamMemberForm(
    ref,
    patch.star ?? item.star,
    patch.level ?? item.level,
    heroChanged ? patch.awake : (patch.awake ?? item.awake),
  );
  return stampResolvedMemberForm({
    ...item,
    ...patch,
    heroName: ref?.name ?? nextName,
    heroId: lookupId ?? info.heroId,
    ...form,
    base: patch.base ?? info.base,
    customBase: patch.base !== undefined,
    resolvedFormKey: undefined,
    panelLoadError: undefined,
  });
}
