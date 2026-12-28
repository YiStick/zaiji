/**
 * @file 将阵容配置档位转换为「御魂计算器」公开契约 LineupHandoffPayload，支持单人与整队联合配装。
 */
import { shikigamiCatalog } from '../../../shared/catalog/shikigami-catalog';
import { isSoulDamageBonusMetric } from '../../../shared/model/soul-metric-catalog';
import type { TeamRelation } from '../../soul-calculator/evaluation';
import { gameTwoPieceEnumToDirection } from '../../soul-calculator/handoff';
import type { LineupHandoffMember, LineupHandoffPayload } from '../../soul-calculator/handoff';
import { heroReferences } from '../../soul-calculator/hero-panels';
import { DEFAULT_KYOKOTSU_ORBS, MAIN_ATTR_META } from './lineup-constants';
import {
  lineupBoundsToSoulRules,
  lineupExtraToPanelBonus,
  resolveSlotCalculatorMetric,
} from './lineup-stat-adapter';
import type { LineupDocument, ShikigamiSlotConfig, SoulMainAttrKey } from './lineup-types';

export type { LineupHandoffMember, LineupHandoffPayload };

/** 兼容别称：供旧引用或外部模块统一识别。 */
export type SoulCalculatorHandoffMember = LineupHandoffMember;
export type SoulCalculatorHandoffPayload = LineupHandoffPayload;

/** 内部主属性键到快照属性键映射表。 */
const MAIN_TO_SNAPSHOT_KEY = new Map<SoulMainAttrKey, string>(
  MAIN_ATTR_META.map((item) => [item.key, item.snapshotKey]),
);

/** 规范化狂骨鬼火数至 0~8 整数区间（缺省采用 DEFAULT_KYOKOTSU_ORBS）。 */
function clampKyokotsuOrbs(orbs: number | undefined): number {
  if (orbs === undefined || !Number.isFinite(orbs)) return DEFAULT_KYOKOTSU_ORBS;
  return Math.max(0, Math.min(8, Math.trunc(orbs)));
}

/** 按图鉴与离线裸面板表归一化槽位觉醒态：SP / UR / N 等不可觉醒式神统一输出 `'none'`。 */
function resolveSlotHandoffAwake(
  heroIdStr: string,
  slotAwake: boolean,
): LineupHandoffMember['awake'] {
  const refEntry = heroReferences.find((item) => item.id === heroIdStr);
  const catalogEntry = shikigamiCatalog[heroIdStr];
  const canAwaken = refEntry
    ? refEntry.canAwaken
    : catalogEntry
      ? catalogEntry.rarity === 'R' || catalogEntry.rarity === 'SR' || catalogEntry.rarity === 'SSR'
      : true;
  if (!canAwaken) return 'none';
  return slotAwake ? 'awake' : 'unawakened';
}

/** 构建单名槽位交接成员结构。@param slot 式神槽位。@returns LineupHandoffMember。 */
function slotToHandoffMember(slot: ShikigamiSlotConfig): LineupHandoffMember {
  const sets: Array<{ id: string; count: number }> = [];
  const setGroups: Array<{ direction: string; count: 2 | 4 }> = [];
  if (slot.soul.pattern === '4+2' || slot.soul.pattern === '4+effect') {
    if (slot.soul.mainSetId) sets.push({ id: slot.soul.mainSetId, count: 4 });
    if (slot.soul.pattern === '4+2' && slot.soul.subSetId) {
      sets.push({ id: slot.soul.subSetId, count: 2 });
    } else if (slot.soul.pattern === '4+effect' && slot.soul.twoPieceEffect !== null) {
      const direction = gameTwoPieceEnumToDirection[slot.soul.twoPieceEffect];
      if (direction) setGroups.push({ direction, count: 2 });
    }
  } else if (slot.soul.pattern === 'boss2' && slot.soul.subSetId) {
    sets.push({ id: slot.soul.subSetId, count: 2 });
  } else if (slot.soul.pattern === '2+2+2') {
    for (const sid of [slot.soul.mainSetId, slot.soul.subSetId, slot.soul.thirdSetId]) {
      if (sid) sets.push({ id: sid, count: 2 });
    }
  }
  const mapMains = (keys: readonly SoulMainAttrKey[]): string[] =>
    keys.map((k) => MAIN_TO_SNAPSHOT_KEY.get(k)).filter((v): v is string => Boolean(v));
  const metric = resolveSlotCalculatorMetric(slot.soul);
  const constraints = lineupBoundsToSoulRules(slot.soul.bounds);
  const extra = lineupExtraToPanelBonus(slot.soul.extra);
  const useDamageBonus =
    isSoulDamageBonusMetric(metric) && slot.soul.damageBonusMode === 'with-set-bonus';
  const heroIdStr = String(slot.heroId);
  const refEntry = heroReferences.find((item) => item.id === heroIdStr);
  return {
    id: slot.id,
    heroId: heroIdStr,
    heroName: refEntry?.name ?? shikigamiCatalog[heroIdStr]?.name ?? `式神 #${slot.heroId}`,
    star: slot.star,
    level: slot.level,
    awake: resolveSlotHandoffAwake(heroIdStr, slot.awake),
    metric,
    sets,
    setGroups: setGroups.length > 0 ? setGroups : undefined,
    mainAttrs: {
      2: mapMains(slot.soul.main2),
      4: mapMains(slot.soul.main4),
      6: mapMains(slot.soul.main6),
    },
    constraints,
    extra,
    maxLevel: slot.soul.maxLevelOnly,
    sixStarOnly: slot.soul.sixStarOnly,
    unequippedOnly: slot.soul.unequippedOnly ?? false,
    excludeInPlan: slot.soul.excludeOccupied ?? false,
    damageBonusMode: useDamageBonus ? 'with-set-bonus' : 'panel',
    damageBonusOptions: useDamageBonus
      ? { kyokotsuOrbs: clampKyokotsuOrbs(slot.soul.kyokotsuOrbs) }
      : undefined,
    floor: slot.soul.targetScore ?? undefined,
    note: slot.note || undefined,
  };
}

/** 将当前阵容档位（或单个指定槽位）转换为御魂计算器公开交接载荷。@param doc 阵容文档。@param variantId 档位标识。@param singleSlotId 若指定则构造单人模式载荷。@returns 交接载荷。 */
export function buildSoulCalculatorHandoff(
  doc: LineupDocument,
  variantId?: string,
  singleSlotId?: string,
): LineupHandoffPayload {
  const variant =
    doc.variants.find((item) => item.id === (variantId ?? doc.activeVariantId)) ?? doc.variants[0];
  if (!variant) throw new Error('阵容文档缺少有效档位，无法构建御魂计算器请求');
  const candidateSlots = singleSlotId
    ? variant.slots.filter((slot) => slot.id === singleSlotId)
    : variant.slots;
  const members: LineupHandoffMember[] = [];
  const validSlotIds = new Set<string>();
  for (const slot of candidateSlots) {
    if (slot.heroId === null || !slot.soul.enabled) continue;
    validSlotIds.add(slot.id);
    members.push(slotToHandoffMember(slot));
  }
  const relations: TeamRelation[] = singleSlotId
    ? []
    : variant.relations
        .filter((rule) => validSlotIds.has(rule.leftSlotId) && validSlotIds.has(rule.rightSlotId))
        .map((rule) => ({
          left: rule.leftSlotId,
          leftStat: rule.stat,
          operator: rule.operator,
          right: rule.rightSlotId,
          rightStat: rule.stat,
          scale: rule.scale,
          offset: rule.offset,
        }));
  return {
    version: 1,
    createdAt: new Date().toISOString(),
    source: 'lineup-configurations',
    mode: singleSlotId ? 'single' : 'team',
    lineupTitle: doc.title,
    variantName: variant.name,
    members,
    relations,
  };
}
