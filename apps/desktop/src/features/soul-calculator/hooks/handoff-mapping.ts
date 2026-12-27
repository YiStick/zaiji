/** @file 阵容交接载荷与单人/整队可编辑表单草稿之间的纯映射工具（含不可觉醒式神与星级等级归一化）。 */
import type { LineupHandoffMember, LineupHandoffPayload } from '../model/lineup-handoff';
import { createPanelBonus } from '../model/panel';
import type { SetRule } from '../model/recipe-types';
import { resolveKyokotsuOrbs } from '../model/set-damage-bonus';
import { resolveDefaultHeroData, type TeamDraftMember } from './team-draft';
import {
  findTeamHeroReference,
  normalizeTeamMemberForm,
  stampResolvedMemberForm,
} from './useTeamMemberPanels';

/** 初始套装规则：四件套与两件套均默认不限。 */
export function initialSetRules(): SetRule[] {
  return [
    { id: '', count: 4, direction: '全部', anyInDirection: false },
    { id: '', count: 2, direction: '全部', anyInDirection: false },
  ];
}

/** 将交接成员的套装与方向组条件转换为表单 SetRule 列表。@param member 交接成员。 */
export function handoffMemberToSetRules(member: LineupHandoffMember): SetRule[] {
  const imported: SetRule[] = [
    ...member.sets.map((item) => ({
      id: item.id,
      count: item.count,
      direction: '全部',
      anyInDirection: false,
    })),
    ...(member.setGroups ?? []).map((group) => ({
      id: '',
      count: group.count,
      direction: group.direction,
      anyInDirection: true,
    })),
  ];
  return imported.length > 0 ? imported : initialSetRules();
}

/** 将交接成员转换为整队可编辑草稿（对 SP/UR/N 强制归一化 `awake: 'none'` 并钳制星级等级）。 */
export function handoffMemberToDraft(member: LineupHandoffMember): TeamDraftMember {
  const ref = findTeamHeroReference(member.heroId, member.heroName);
  const fallback = resolveDefaultHeroData(member.heroName, member.heroId);
  const form = normalizeTeamMemberForm(ref, member.star, member.level, member.awake);
  const customBase = member.base !== undefined;
  const draft: TeamDraftMember = {
    id: member.id,
    heroName: ref?.name ?? member.heroName,
    heroId: member.heroId ?? fallback.heroId,
    star: form.star,
    level: form.level,
    awake: form.awake,
    base: member.base ?? fallback.base,
    metric: member.metric,
    sets: handoffMemberToSetRules(member),
    mainAttrs: member.mainAttrs,
    constraints: member.constraints,
    extra: createPanelBonus(member.extra),
    maxLevel: member.maxLevel ?? true,
    sixStarOnly: member.sixStarOnly ?? false,
    unequippedOnly: member.unequippedOnly ?? false,
    damageBonusMode: member.damageBonusMode ?? 'panel',
    kyokotsuOrbs: resolveKyokotsuOrbs(member.damageBonusOptions),
    floor: member.floor,
    requiredUids: member.requiredUids,
    note: member.note,
    ...(customBase ? { customBase: true } : {}),
  };
  return stampResolvedMemberForm(draft);
}

/** 将阵容交接载荷完整映射为整队草稿、跨成员约束与预设排除开关。@param payload 交接载荷。 */
export function handoffPayloadToTeamState(payload: LineupHandoffPayload) {
  return {
    title: payload.variantName
      ? `${payload.lineupTitle} · ${payload.variantName}`
      : payload.lineupTitle,
    members: payload.members.map(handoffMemberToDraft),
    relations: payload.relations,
    excludedUids: payload.excludedUids ?? [],
    excludePresets: payload.members.some((member) => member.excludeInPlan === true),
  };
}
