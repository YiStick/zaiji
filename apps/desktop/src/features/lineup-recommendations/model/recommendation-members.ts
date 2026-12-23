/** @file 将原稿成员表达与已核实离线配装转换为一图流位置，保留备选、数量范围及未注明状态。 */
import { resolveRecommendationHero } from './recommendation-hero';
import {
  getLineupLoadout,
  resolveHunling,
  resolveOnmyojiIdentity,
  resolveSoulSets,
} from './recommendation-loadouts';
import type { RawMemberLoadout, RawOnmyojiLoadout } from './recommendation-loadouts';
import { alignBuiltinMemberSlots } from './recommendation-member-align';
import { recommendationRequirement } from './recommendation-requirements';
import { recommendationSlots } from './recommendation-slots';
import type { LineupRecommendation, RecommendationMember } from './recommendation-types';

/** 任意式神仅替换显示图标，不把占位名称或阵容身份改成奉为达摩。 */
const flexibleAvatar = resolveRecommendationHero('奉为达摩').avatar;

/**
 * 构建首列阴阳师成员展示对象，独立挂载契灵信息且不附带式神御魂字段。
 * @param onmyojiLoadout 已核实的阴阳师与契灵配置，未注明时为 undefined。
 * @returns 首列阴阳师成员对象。
 */
function buildOnmyojiMember(onmyojiLoadout?: RawOnmyojiLoadout): RecommendationMember {
  /** identity 仅在核实配置指明具体阴阳师/英杰时替换「任意阴阳师」。 */
  const identity = resolveOnmyojiIdentity(onmyojiLoadout?.names);
  const name = identity?.name ?? '任意阴阳师';
  return {
    id: 'onmyoji',
    name,
    originalName: name,
    avatar: identity?.avatar ?? null,
    avatarKind: 'onmyoji',
    placeholder: identity ? undefined : '任意',
    role: 'onmyoji',
    action: onmyojiLoadout?.action ?? '妖术',
    skills: onmyojiLoadout?.skills ?? null,
    soulSets: null,
    soulText: null,
    mainStats: null,
    speed: onmyojiLoadout?.speed ?? null,
    loadoutDetail: onmyojiLoadout?.loadoutDetail ?? null,
    hunling: resolveHunling(onmyojiLoadout?.hunling),
  };
}

/**
 * 解析单个式神或占位槽位的基础身份，缺失配装保持 null。
 * @param text 原稿成员或备选表达。
 * @param index 稳定位置序号。
 * @returns 基础成员展示对象。
 */
function shikigamiMember(text: string, index: number): RecommendationMember {
  /** id 按位置区分同名式神，未知与任意位置保留不同含义。 */
  const id = `member-${index}`;
  const emptyLoadout = {
    soulSets: null,
    soulText: null,
    mainStats: null,
    speed: null,
    loadoutDetail: null,
    hunling: null,
  };
  if (text === '未注明' || text.startsWith('任意')) {
    return {
      id,
      name: text,
      originalName: text,
      avatar: text.startsWith('任意') ? flexibleAvatar : null,
      placeholder: text === '未注明' ? '—' : '任意',
      role: text === '未注明' ? 'unknown' : 'flexible',
      action: '妖术',
      skills: null,
      ...emptyLoadout,
    };
  }
  /** choices 保留斜线备选，头像只取明确的首个候选，不推断二者可以同时上场。 */
  const choices = text.split('/').map((name) => resolveRecommendationHero(name));
  return {
    id,
    name: choices.map((choice) => choice.name).join(' / '),
    originalName: text,
    avatar: choices[0]?.avatar ?? null,
    role: 'shikigami',
    action: '妖术',
    skills: null,
    ...emptyLoadout,
  };
}

/**
 * 将单个配装条目合并到基础式神成员展示对象上。
 * @param entryId 推荐阵容稳定编号。
 * @param base 基础成员展示对象（原稿未标注成员时为 null）。
 * @param index 输出位置序号。
 * @param memberLoadout 匹配到的配装条目。
 * @param replaceIdentity 是否使用配装中的真实式神名替换原稿占位身份。
 * @returns 合并后的完整成员对象。
 */
function applyMemberLoadout(
  entryId: string,
  base: RecommendationMember | null,
  index: number,
  memberLoadout: RawMemberLoadout | undefined,
  replaceIdentity: boolean,
): RecommendationMember {
  const resolvedBase =
    !base || (replaceIdentity && memberLoadout?.memberName)
      ? shikigamiMember(memberLoadout?.memberName?.trim() || '未注明', index)
      : base;
  const req = recommendationRequirement(entryId, resolvedBase.name);
  const soulSets = resolveSoulSets(memberLoadout?.souls);
  const soulText =
    memberLoadout?.soulText ?? (soulSets ? soulSets.map((item) => item.name).join('·') : null);
  return {
    ...resolvedBase,
    id: `member-${index}`,
    action: memberLoadout?.action ?? req.action,
    skills: req.skills ?? memberLoadout?.skills ?? null,
    soulSets,
    soulText,
    mainStats: memberLoadout?.mainStats ?? null,
    speed: memberLoadout?.speed ?? null,
    loadoutDetail: memberLoadout?.loadoutDetail ?? null,
    hunling: null,
  };
}

/** 生成成员展示。@param entry 已校验资料。@returns 首列阴阳师及原稿成员，合并已核实离线配装。 */
export function recommendationMembers(entry: LineupRecommendation): RecommendationMember[] {
  const loadout = getLineupLoadout(entry.id);
  const slots = recommendationSlots(entry.composition);
  const hasLoadoutMembers = Boolean(loadout?.members && loadout.members.length > 0);
  if (slots.length === 0 && !hasLoadoutMembers) return [];

  const baseMembers = slots.map((slot, index) => shikigamiMember(slot, index));
  const aligned = alignBuiltinMemberSlots(baseMembers, loadout?.members);

  return [
    buildOnmyojiMember(loadout?.onmyoji),
    ...aligned.map((item, index) =>
      applyMemberLoadout(entry.id, item.base, index, item.loadout, item.replaceIdentity),
    ),
  ];
}
