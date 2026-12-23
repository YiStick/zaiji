/** @file 严格解码并校验阵容配置送入御魂计算器的外部交接载荷。 */
import { metrics } from './config';
import type { TeamRelation } from './evaluation-types';
import { emptyBonus } from './panel';
import type { PanelBonus, PanelStats } from './panel';
import type { Constraint, DamageBonusOptions, Metric, SetGroupRule } from './search-types';
import { validSetGroupDirections } from './set-groups';
import type { LineupHandoffMember, LineupHandoffPayload } from './lineup-handoff-types';
export {
  LINEUP_HANDOFF_EVENT,
  LINEUP_HANDOFF_STORAGE_KEY,
  gameMetricIdToMetric,
  gameTwoPieceEnumToDirection,
  handoffMemberToSearchOptions,
  handoffToTeamSearchRequest,
} from './lineup-handoff-types';
export type { LineupHandoffMember, LineupHandoffPayload } from './lineup-handoff-types';

/** 合法指标集合。 */
const validMetricSet = new Set<string>(metrics.map((item) => item.key));
/** 基础面板八项字段。 */
const baseStatKeys: readonly (keyof PanelStats)[] = [
  'attack',
  'hp',
  'defense',
  'speed',
  'crit',
  'critDamage',
  'effectHit',
  'effectResist',
];
/** 额外属性十一项字段。 */
const bonusKeys = Object.keys(emptyBonus) as (keyof PanelBonus)[];

/** 将未知输入转为对象。@param value 未知值。@returns 普通对象或空。 */
function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** 校验可选裸面板。@param raw 原始对象。@returns 合法面板或未提供。 */
function decodeBase(raw: unknown): PanelStats | undefined {
  const item = asRecord(raw);
  if (!item) return undefined;
  const panel = {} as PanelStats;
  for (const key of baseStatKeys) {
    const value = item[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return undefined;
    panel[key] = value;
  }
  return panel;
}

/** 校验可选额外属性局部对象。@param raw 原始对象。@returns 合法局部额外属性或未提供。 */
function decodeExtra(raw: unknown): Partial<PanelBonus> | undefined {
  const item = asRecord(raw);
  if (!item) return undefined;
  const extra: Partial<PanelBonus> = {};
  for (const key of bonusKeys) {
    const value = item[key];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) extra[key] = value;
  }
  return Object.keys(extra).length > 0 ? extra : undefined;
}

/** 校验单条属性约束。@param raw 原始条目。@returns 合法约束或空。 */
function decodeConstraint(raw: unknown): Constraint | null {
  const item = asRecord(raw);
  if (!item || typeof item.metric !== 'string' || !validMetricSet.has(item.metric)) return null;
  const min = item.min === null || item.min === undefined ? null : Number(item.min);
  const max = item.max === null || item.max === undefined ? null : Number(item.max);
  if ((min !== null && !Number.isFinite(min)) || (max !== null && !Number.isFinite(max))) {
    return null;
  }
  if (min !== null && max !== null && min > max) return null;
  return { metric: item.metric as Metric, min, max };
}

/** 校验具体套装与方向套装组。@param rawSets 原始套装。@param rawGroups 原始方向组。@returns 清洗结果。 */
function decodeSuitRules(rawSets: unknown, rawGroups: unknown) {
  const sets: { id: string; count: number }[] = [];
  if (Array.isArray(rawSets)) {
    for (const entry of rawSets) {
      const rule = asRecord(entry);
      if (
        rule &&
        typeof rule.id === 'string' &&
        rule.id.trim() &&
        typeof rule.count === 'number' &&
        Number.isInteger(rule.count) &&
        rule.count >= 1 &&
        rule.count <= 6
      ) {
        sets.push({ id: rule.id, count: rule.count });
      }
    }
  }
  const setGroups: SetGroupRule[] = [];
  if (Array.isArray(rawGroups)) {
    for (const entry of rawGroups) {
      const group = asRecord(entry);
      if (
        group &&
        typeof group.direction === 'string' &&
        validSetGroupDirections.includes(group.direction) &&
        (group.count === 2 || group.count === 4)
      ) {
        setGroups.push({ direction: group.direction, count: group.count });
      }
    }
  }
  return { sets, setGroups: setGroups.length > 0 ? setGroups : undefined };
}

/** 校验增伤口径参数。@param raw 原始对象。@returns 合法增伤参数或未提供。 */
function decodeDamageOptions(raw: unknown): DamageBonusOptions | undefined {
  const item = asRecord(raw);
  if (!item) return undefined;
  const orbs = item.kyokotsuOrbs;
  if (typeof orbs === 'number' && Number.isFinite(orbs)) {
    return { kyokotsuOrbs: Math.max(0, Math.min(8, orbs)) };
  }
  return undefined;
}

/** 校验单个交接成员。@param raw 原始成员对象。@returns 合法成员或空。 */
function decodeMember(raw: unknown): LineupHandoffMember | null {
  const item = asRecord(raw);
  if (!item || typeof item.id !== 'string' || !item.id.trim()) return null;
  if (typeof item.heroName !== 'string' || !item.heroName.trim()) return null;
  if (typeof item.metric !== 'string' || !validMetricSet.has(item.metric)) return null;
  const { sets, setGroups } = decodeSuitRules(item.sets, item.setGroups);
  const constraints = Array.isArray(item.constraints)
    ? item.constraints.map(decodeConstraint).filter((r): r is Constraint => r !== null)
    : [];
  const mainAttrs: Record<number, string[]> = {};
  const rawMain = asRecord(item.mainAttrs);
  if (rawMain) {
    for (const slot of [2, 4, 6]) {
      const list = rawMain[String(slot)];
      if (Array.isArray(list)) {
        mainAttrs[slot] = list.filter((key): key is string => typeof key === 'string');
      }
    }
  }
  const awake =
    item.awake === 'awake' || item.awake === 'unawakened' || item.awake === 'none'
      ? item.awake
      : 'awake';
  return {
    id: item.id,
    heroId: typeof item.heroId === 'string' ? item.heroId : undefined,
    heroName: item.heroName,
    star: typeof item.star === 'number' && Number.isInteger(item.star) ? item.star : 6,
    level: typeof item.level === 'number' && Number.isInteger(item.level) ? item.level : 40,
    awake,
    base: decodeBase(item.base),
    metric: item.metric as Metric,
    sets,
    setGroups,
    mainAttrs,
    constraints,
    extra: decodeExtra(item.extra),
    maxLevel: typeof item.maxLevel === 'boolean' ? item.maxLevel : true,
    sixStarOnly: typeof item.sixStarOnly === 'boolean' ? item.sixStarOnly : false,
    unequippedOnly: typeof item.unequippedOnly === 'boolean' ? item.unequippedOnly : false,
    excludeInPlan: typeof item.excludeInPlan === 'boolean' ? item.excludeInPlan : false,
    damageBonusMode: item.damageBonusMode === 'with-set-bonus' ? 'with-set-bonus' : 'panel',
    damageBonusOptions: decodeDamageOptions(item.damageBonusOptions),
    floor: typeof item.floor === 'number' && Number.isFinite(item.floor) ? item.floor : undefined,
    requiredUids: Array.isArray(item.requiredUids)
      ? item.requiredUids.filter((uid): uid is string => typeof uid === 'string')
      : undefined,
    note: typeof item.note === 'string' ? item.note : undefined,
  };
}

/**
 * 严格解码并校验从存储或事件收到的阵容交接载荷。
 * @param raw 外部 JSON 数据。
 * @returns 合法的阵容交接对象；非法或为空时返回空。
 */
export function decodeLineupHandoff(raw: unknown): LineupHandoffPayload | null {
  const item = asRecord(raw);
  if (!item || item.version !== 1 || !Array.isArray(item.members)) return null;
  if (typeof item.lineupTitle !== 'string' || typeof item.createdAt !== 'string') return null;
  const members = item.members
    .map(decodeMember)
    .filter((member): member is LineupHandoffMember => member !== null);
  if (members.length === 0 || members.length > 5) return null;
  const source =
    item.source === 'lineup-configurations' ||
    item.source === 'team-presets' ||
    item.source === 'manual'
      ? item.source
      : 'lineup-configurations';
  const mode = item.mode === 'single' ? 'single' : 'team';
  const relations = Array.isArray(item.relations) ? (item.relations as TeamRelation[]) : [];
  const excludedUids = Array.isArray(item.excludedUids)
    ? item.excludedUids.filter((uid): uid is string => typeof uid === 'string')
    : undefined;
  return {
    version: 1,
    createdAt: item.createdAt,
    source,
    mode,
    lineupTitle: item.lineupTitle,
    variantName: typeof item.variantName === 'string' ? item.variantName : undefined,
    members,
    relations,
    excludedUids,
  };
}
