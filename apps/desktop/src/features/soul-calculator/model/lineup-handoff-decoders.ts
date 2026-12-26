/** @file 阵容交接载荷子字段解码与跨成员面板关系深层校验辅助函数。 */
import { metrics } from './config';
import type { TeamRelation } from './evaluation-types';
import { emptyBonus } from './panel';
import type { PanelBonus, PanelStats } from './panel';
import type { Constraint, DamageBonusOptions, Metric, SetGroupRule } from './search-types';
import { validSetGroupDirections } from './set-groups';

/** 合法指标集合。 */
export const validMetricSet = new Set<string>(metrics.map((item) => item.key));
/** 基础面板八项字段。 */
export const baseStatKeys: readonly (keyof PanelStats)[] = [
  'attack',
  'hp',
  'defense',
  'speed',
  'crit',
  'critDamage',
  'effectHit',
  'effectResist',
];
const bonusKeys = Object.keys(emptyBonus) as (keyof PanelBonus)[];
const validRelationOps = new Set<TeamRelation['operator']>(['gt', 'gte', 'lt', 'lte']);

/** 将未知输入转为普通键值对象。 */
export function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** 校验可选裸面板。 */
export function decodeBase(raw: unknown): PanelStats | undefined {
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

/** 校验可选额外属性局部对象。 */
export function decodeExtra(raw: unknown): Partial<PanelBonus> | undefined {
  const item = asRecord(raw);
  if (!item) return undefined;
  const extra: Partial<PanelBonus> = {};
  for (const key of bonusKeys) {
    const value = item[key];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) extra[key] = value;
  }
  return Object.keys(extra).length > 0 ? extra : undefined;
}

/** 校验单条属性约束。 */
export function decodeConstraint(raw: unknown): Constraint | null {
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

/** 校验具体套装与方向套装组。 */
export function decodeSuitRules(rawSets: unknown, rawGroups: unknown) {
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

/** 校验增伤口径参数。 */
export function decodeDamageOptions(raw: unknown): DamageBonusOptions | undefined {
  const item = asRecord(raw);
  if (!item) return undefined;
  const orbs = item.kyokotsuOrbs;
  if (typeof orbs === 'number' && Number.isFinite(orbs)) {
    return { kyokotsuOrbs: Math.max(0, Math.min(8, orbs)) };
  }
  return undefined;
}

/** 逐条校验并过滤跨成员面板与配速关系，杜绝非法引用或非有限数值进入分配器。 */
export function decodeRelations(
  rawRelations: unknown,
  memberIds: ReadonlySet<string>,
): TeamRelation[] {
  if (!Array.isArray(rawRelations)) return [];
  const result: TeamRelation[] = [];
  for (const entry of rawRelations) {
    const rule = asRecord(entry);
    if (
      !rule ||
      typeof rule.left !== 'string' ||
      typeof rule.right !== 'string' ||
      !memberIds.has(rule.left) ||
      !memberIds.has(rule.right) ||
      typeof rule.leftStat !== 'string' ||
      !baseStatKeys.includes(rule.leftStat as keyof PanelStats) ||
      typeof rule.rightStat !== 'string' ||
      !baseStatKeys.includes(rule.rightStat as keyof PanelStats) ||
      typeof rule.operator !== 'string' ||
      !validRelationOps.has(rule.operator as TeamRelation['operator'])
    ) {
      continue;
    }
    if (
      rule.scale !== undefined &&
      (typeof rule.scale !== 'number' || !Number.isFinite(rule.scale))
    ) {
      continue;
    }
    if (
      rule.offset !== undefined &&
      (typeof rule.offset !== 'number' || !Number.isFinite(rule.offset))
    ) {
      continue;
    }
    result.push({
      left: rule.left,
      leftStat: rule.leftStat as keyof PanelStats,
      right: rule.right,
      rightStat: rule.rightStat as keyof PanelStats,
      operator: rule.operator as TeamRelation['operator'],
      ...(rule.scale !== undefined ? { scale: rule.scale } : {}),
      ...(rule.offset !== undefined ? { offset: rule.offset } : {}),
    });
  }
  return result;
}
