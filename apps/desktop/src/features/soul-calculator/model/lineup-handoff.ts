/** @file 严格解码并校验阵容配置送入御魂计算器的外部交接载荷。 */
import type { Constraint, Metric } from './search-types';
import {
  asRecord,
  decodeBase,
  decodeConstraint,
  decodeDamageOptions,
  decodeExtra,
  decodeRelations,
  decodeSuitRules,
  validMetricSet,
} from './lineup-handoff-decoders';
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
  const memberIds = new Set(members.map((m) => m.id));
  const source =
    item.source === 'lineup-configurations' ||
    item.source === 'team-presets' ||
    item.source === 'manual'
      ? item.source
      : 'lineup-configurations';
  const mode = item.mode === 'single' ? 'single' : 'team';
  const relations = decodeRelations(item.relations, memberIds);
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
