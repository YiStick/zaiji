/**
 * @file 阵容配置界面展示格式化器与图鉴解析器：解析式神、御魂、阴阳师、契灵与区间约束。
 */
import { roleCatalog } from '../../../shared/catalog/role-catalog';
import { shikigamiCatalog } from '../../../shared/catalog/shikigami-catalog';
import {
  MAIN_ATTR_META,
  TA_METRIC_OPTIONS,
  TWO_PIECE_EFFECT_LABELS,
} from '../model/lineup-constants';
import type {
  AiSkillPolicy,
  LineupBoundStatKey,
  ShikigamiSlotConfig,
  SlotSoulRequirement,
  SoulMainAttrKey,
  StatBound,
} from '../model/lineup-types';
import {
  AI_SKILL_CHOICES,
  COLLAB_HERO_IDS,
  CONTRACT_SPIRIT_MAP,
  SOUL_NAME_MAP,
} from './lineup-display-data';

/** 主属性键到单字简写的映射。 */
const MAIN_SHORT_MAP = new Map<SoulMainAttrKey, string>(
  MAIN_ATTR_META.map((item) => [item.key, item.short]),
);

/** 解析式神名称、稀有度与本地头像地址。@param heroId 式神编号。@returns 展示元数据。 */
export function resolveHeroDisplay(heroId: number | null): {
  readonly name: string;
  readonly rarity: string;
  readonly avatar: string | null;
} {
  if (heroId === null) return { name: '待选式神', rarity: '--', avatar: null };
  const entry = shikigamiCatalog[String(heroId)];
  return {
    name: entry?.name ?? `式神 #${heroId}`,
    rarity: entry?.rarity ?? '?',
    avatar: entry?.avatar ?? `/assets/shikigami/${heroId}.png`,
  };
}

/** 解析阴阳师/英杰展示信息。@param roleId 角色编号。@returns 名称、分组及头像。 */
export function resolveRoleDisplay(roleId: number): {
  readonly name: string;
  readonly groupLabel: string;
  readonly avatar: string;
} {
  const entry = roleCatalog.get(roleId) ?? roleCatalog.get(10)!;
  return {
    name: entry.name,
    groupLabel: entry.group === 'champions' ? '英杰' : '阴阳师',
    avatar: entry.avatar,
  };
}

/** 解析御魂名称与图标地址。@param setId 御魂套装编号。@returns 名称与图标路径。 */
export function resolveSoulDisplay(setId: string | null | undefined): {
  readonly name: string;
  readonly icon: string | null;
} {
  if (!setId) return { name: '散件/未选', icon: null };
  return {
    name: SOUL_NAME_MAP[setId] ?? `御魂 ${setId}`,
    icon: `/assets/souls/${setId}.png`,
  };
}

/** 解析契灵名称、说明与图标地址。@param hunlingId 契灵编号。@param shiny 是否绮彩。@returns 展示信息。 */
export function resolveHunlingDisplay(
  hunlingId: number | null,
  shiny = false,
): {
  readonly name: string;
  readonly desc: string;
  readonly icon: string | null;
} {
  if (hunlingId === null) return { name: '无契灵要求', desc: '不限定携带契灵', icon: null };
  const entry = CONTRACT_SPIRIT_MAP[String(hunlingId)];
  const suffix = shiny ? 'shiny-transparent.png' : 'game.png';
  return {
    name: entry?.name ?? `契灵 #${hunlingId}`,
    desc: entry?.desc ?? '',
    icon: `/assets/hunlings/${hunlingId}-${suffix}`,
  };
}

/** 格式化行动锁标签。@param policy 技能锁策略。@returns 简短中文文案。 */
export function formatAiSkillLabel(policy: AiSkillPolicy): string {
  const hit = AI_SKILL_CHOICES.find((item) => item.value === policy);
  if (hit) return hit.label;
  return typeof policy === 'number' ? `锁#${policy}` : '妖术';
}

/** 格式化御魂套装摘要文案。@param soul 槽位御魂配置。@returns 简短套装组合名。 */
export function formatSoulComboLabel(soul: SlotSoulRequirement): string {
  if (!soul.enabled || soul.pattern === 'none') return '不限御魂';
  if (soul.pattern === 'broken') return '纯散件';
  const mainName = soul.mainSetId ? resolveSoulDisplay(soul.mainSetId).name : '未选主套';
  if (soul.pattern === 'boss2') {
    const boss = soul.subSetId ? resolveSoulDisplay(soul.subSetId).name : '首领2';
    return `${boss} + 散件`;
  }
  if (soul.pattern === '4+effect') {
    const eff =
      soul.twoPieceEffect !== null
        ? TWO_PIECE_EFFECT_LABELS[soul.twoPieceEffect].slice(0, 2)
        : '属性2';
    return `${mainName} + ${eff}2`;
  }
  if (soul.pattern === '2+2+2') {
    const names = [soul.mainSetId, soul.subSetId, soul.thirdSetId]
      .filter((id): id is string => Boolean(id))
      .map((id) => resolveSoulDisplay(id).name);
    return names.length > 0 ? names.join(' + ') : '2+2+2 待选';
  }
  const subName = soul.subSetId ? resolveSoulDisplay(soul.subSetId).name : '散件';
  return `${mainName} + ${subName}`;
}

/** 格式化 2/4/6 主属性简称（如 攻/攻/爆）。@param soul 御魂配置。@returns 主属性摘要。 */
export function formatMain246(soul: SlotSoulRequirement): string {
  const joinPos = (keys: readonly SoulMainAttrKey[]) =>
    keys.length > 0 ? keys.map((key) => MAIN_SHORT_MAP.get(key) ?? '?').join('·') : '任意';
  return `${joinPos(soul.main2)} / ${joinPos(soul.main4)} / ${joinPos(soul.main6)}`;
}

/** 获取指定计算指标中文名。@param metricId 指标编号。@returns 中文名。 */
export function formatMetricName(metricId: number): string {
  return TA_METRIC_OPTIONS.find((item) => item.id === metricId)?.label ?? '伤害输出';
}

/** 读取槽位指定属性的区间约束。@param slot 式神槽位。@param stat 属性键。@returns StatBound 或 null。 */
export function getSlotStatBound(
  slot: ShikigamiSlotConfig,
  stat: LineupBoundStatKey,
): StatBound | null {
  return slot.soul.bounds.find((item) => item.stat === stat) ?? null;
}

/** 更新槽位某属性的上下限，上下限皆空时自动移除该条约束。@param bounds 原列表。@param stat 属性键。@param min 下限。@param max 上限。@returns 新约束数组。 */
export function upsertStatBound(
  bounds: readonly StatBound[],
  stat: LineupBoundStatKey,
  min: number | null,
  max: number | null,
): readonly StatBound[] {
  const rest = bounds.filter((item) => item.stat !== stat);
  if (min === null && max === null) return rest;
  return [...rest, { stat, min, max }];
}

/** 判断式神是否命中指定稀有度筛选页签。@param heroId 式神编号。@param rarity 图鉴稀有度。@param tab 页签。@returns 是否匹配。 */
export function matchesRarityTab(
  heroId: string,
  rarity: string | null | undefined,
  tab: string,
): boolean {
  if (tab === '全部') return true;
  if (tab === '联动') return COLLAB_HERO_IDS.has(heroId);
  if (tab === '呱太') return rarity === '呱太' || rarity === 'G';
  return (rarity ?? '').toUpperCase() === tab;
}
