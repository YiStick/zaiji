/** @file 整队联合配装最近一次结果的纯业务缓存契约、严格校验与脱敏快照构造。 */
import { metrics } from './config';
import type { Metric } from './search-types';
import type { TeamSearchOutcome } from './team-search';

/** 整队最近一次计算的本地持久化键（独立于单式神缓存）。 */
export const teamResultCacheKey = 'soul-calculator:last-team-result:v1';

/** 随整队结果一并缓存的最小成员展示摘要，确保跨页重进仍能准确还原成员名与指标。 */
export interface CachedTeamMemberMeta {
  /** 成员槽位标识、可选式神编号、名称与优化指标。 */
  readonly id: string;
  readonly heroId?: string;
  readonly heroName: string;
  readonly metric: Metric;
}

/** 整队计算持久化快照。 */
export interface CachedTeamCalculation {
  /** 缓存协议版本。 */
  readonly version: 1;
  /** 完成时间戳与阵容标题。 */
  readonly computedAt: string;
  readonly lineupTitle: string;
  /** 对应本次结果的成员展示摘要。 */
  readonly members: readonly CachedTeamMemberMeta[];
  /** 完整整队分配结果。 */
  readonly outcome: TeamSearchOutcome;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function validMemberMeta(value: unknown): value is CachedTeamMemberMeta {
  const item = asRecord(value);
  return (
    !!item &&
    typeof item.id === 'string' &&
    (item.heroId == null || typeof item.heroId === 'string') &&
    typeof item.heroName === 'string' &&
    metrics.some((m) => m.key === item.metric)
  );
}

const PANEL_STAT_KEYS = [
  'attack',
  'hp',
  'defense',
  'speed',
  'crit',
  'critDamage',
  'effectHit',
  'effectResist',
] as const;
const ALLOCATION_STATUSES = new Set([
  'optimal-in-pools',
  'feasible-in-pools',
  'no-solution-in-pools',
  'budget-without-solution',
  'invalid',
]);
const EVAL_STATUSES = new Set(['valid', 'infeasible', 'incomplete', 'invalid']);

function validPanel(value: unknown): boolean {
  const item = asRecord(value);
  if (!item) return false;
  return PANEL_STAT_KEYS.every(
    (key) => typeof item[key] === 'number' && Number.isFinite(item[key] as number),
  );
}

function validSelectedEvaluation(value: unknown): boolean {
  const item = asRecord(value);
  if (!item) return false;
  return (
    typeof item.profileId === 'string' &&
    typeof item.snapshotId === 'string' &&
    typeof item.status === 'string' &&
    EVAL_STATUSES.has(item.status) &&
    (item.score === null || (typeof item.score === 'number' && Number.isFinite(item.score))) &&
    (item.panel === null || validPanel(item.panel)) &&
    Array.isArray(item.pieces) &&
    item.pieces.every((piece) => asRecord(piece) !== null) &&
    Array.isArray(item.uids) &&
    item.uids.every((uid) => typeof uid === 'string') &&
    Array.isArray(item.reasons) &&
    item.reasons.every((r) => typeof r === 'string')
  );
}

function validMemberSummary(value: unknown): boolean {
  const item = asRecord(value);
  return (
    !!item &&
    typeof item.id === 'string' &&
    typeof item.name === 'string' &&
    typeof item.candidateCount === 'number' &&
    Number.isFinite(item.candidateCount) &&
    typeof item.checked === 'number' &&
    Number.isFinite(item.checked) &&
    typeof item.truncated === 'boolean' &&
    typeof item.incomplete === 'number' &&
    Number.isFinite(item.incomplete)
  );
}

/**
 * 严格解码本地整队缓存，损坏或结构非法时安全返回 null。
 * @param value JSON.parse 产出的未知数据。
 * @returns 合法整队缓存或 null。
 */
export function decodeCachedTeamCalculation(value: unknown): CachedTeamCalculation | null {
  const item = asRecord(value);
  const outcome = asRecord(item?.outcome);
  const allocation = asRecord(outcome?.allocation);
  if (
    !item ||
    !outcome ||
    !allocation ||
    item.version !== 1 ||
    typeof item.computedAt !== 'string' ||
    typeof item.lineupTitle !== 'string' ||
    !Array.isArray(item.members) ||
    item.members.length > 5 ||
    !item.members.every(validMemberMeta) ||
    typeof allocation.status !== 'string' ||
    !ALLOCATION_STATUSES.has(allocation.status) ||
    typeof allocation.visited !== 'number' ||
    !Number.isFinite(allocation.visited) ||
    !Array.isArray(allocation.selected) ||
    !allocation.selected.every(validSelectedEvaluation) ||
    !Array.isArray(allocation.reasons) ||
    !allocation.reasons.every((r) => typeof r === 'string') ||
    !Array.isArray(outcome.memberSummaries) ||
    !outcome.memberSummaries.every(validMemberSummary) ||
    typeof outcome.usedResidualExpansion !== 'boolean'
  ) {
    return null;
  }
  return item as unknown as CachedTeamCalculation;
}

/**
 * 构造可落盘的整队结果缓存快照。
 * @param lineupTitle 阵容名称。
 * @param members 参与本次计算的成员草稿列表。
 * @param outcome 整队联合求解结果。
 * @returns 可序列化缓存对象。
 */
export function buildCachedTeamCalculation(
  lineupTitle: string,
  members: readonly CachedTeamMemberMeta[],
  outcome: TeamSearchOutcome,
): CachedTeamCalculation {
  return {
    version: 1,
    computedAt: new Date().toISOString(),
    lineupTitle,
    members: members.map(({ id, heroId, heroName, metric }) => ({
      id,
      heroId,
      heroName,
      metric,
    })),
    outcome,
  };
}
