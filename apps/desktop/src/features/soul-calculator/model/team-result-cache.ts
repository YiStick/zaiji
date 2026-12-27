/** @file 整队联合配装最近一次结果的纯业务缓存契约、账号/条件签名校验与脱敏快照构造。 */
import { resolveCacheAccountKey } from '../../../shared/identity/account-key';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { metrics } from './config';
import type { Metric } from './search-types';
import type { TeamSearchOutcome, TeamSearchRequest } from './team-search';

/** 整队最近一次计算的本地持久化键（独立于单式神缓存）。 */
export const teamResultCacheKey = 'soul-calculator:last-team-result:v1';

/** 随整队结果一并缓存的最小成员展示摘要，确保跨页重进或修改草稿后仍准确还原求解当时的成员名与指标。 */
export interface CachedTeamMemberMeta {
  /** 成员槽位标识、可选式神编号、名称与优化指标。 */
  readonly id: string;
  readonly heroId?: string;
  readonly heroName: string;
  readonly metric: Metric;
}

/** 整队计算持久化快照（附带账号隔离标识与求解条件签名，防切号串号张冠李戴）。 */
export interface CachedTeamCalculation {
  readonly version: 1;
  readonly computedAt: string;
  readonly lineupTitle: string;
  /** 求解所属账号唯一键与可读展示标签（旧缓存缺失时视为未绑定特定账号）。 */
  readonly accountKey?: string | null;
  readonly accountLabel?: string;
  /** 求解当时的完整输入签名（账号快照时间戳 + 库存规模 + 成员与关系条件）。 */
  readonly signature?: string;
  readonly members: readonly CachedTeamMemberMeta[];
  readonly outcome: TeamSearchOutcome;
}

/** 从账号快照提取稳定的账号隔离键（复用共享层 resolveCacheAccountKey）与可读角色标签。 */
export function resolveTeamAccountIdentity(data: AccountSnapshot | null | undefined): {
  readonly accountKey: string | null;
  readonly accountLabel: string;
} {
  if (!data) return { accountKey: null, accountLabel: '未读取角色' };
  const shortId = data.short_id != null ? String(data.short_id).trim() : '';
  const name = typeof data.name === 'string' ? data.name.trim() : '';
  return {
    accountKey: resolveCacheAccountKey(data),
    accountLabel: `${name || '未命名角色'}${shortId ? `（${shortId}）` : ''}`,
  };
}

/** 生成整队求解的稳定条件签名，用于检测同账号下修改式神/配速条件或重读库存后的过期态。 */
export function teamCalculationSignature(
  data: AccountSnapshot | null | undefined,
  request: TeamSearchRequest,
  lineupTitle: string,
): string {
  const { accountKey } = resolveTeamAccountIdentity(data);
  return JSON.stringify({
    accountKey,
    capturedAt: data?.captured_at ?? null,
    soulCount: data?.souls?.length ?? 0,
    lineupTitle,
    members: request.members,
    relations: request.relations,
    excludedUids: request.excludedUids ?? [],
  });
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
  return (
    !!item && PANEL_STAT_KEYS.every((k) => typeof item[k] === 'number' && Number.isFinite(item[k]))
  );
}

function validSelectedEvaluation(value: unknown): boolean {
  const item = asRecord(value);
  return (
    !!item &&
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

/** 严格解码本地整队缓存，损坏或结构非法时安全返回 null。 */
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
    (item.accountKey !== undefined &&
      item.accountKey !== null &&
      typeof item.accountKey !== 'string') ||
    (item.accountLabel !== undefined && typeof item.accountLabel !== 'string') ||
    (item.signature !== undefined && typeof item.signature !== 'string') ||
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

/** 构造可落盘的整队结果缓存快照（附带账号键与求解签名）。 */
export function buildCachedTeamCalculation(
  lineupTitle: string,
  members: readonly CachedTeamMemberMeta[],
  outcome: TeamSearchOutcome,
  meta?: {
    readonly accountKey?: string | null;
    readonly accountLabel?: string;
    readonly signature?: string;
  },
): CachedTeamCalculation {
  return {
    version: 1,
    computedAt: new Date().toISOString(),
    lineupTitle,
    ...(meta?.accountKey !== undefined ? { accountKey: meta.accountKey } : {}),
    ...(meta?.accountLabel !== undefined ? { accountLabel: meta.accountLabel } : {}),
    ...(meta?.signature !== undefined ? { signature: meta.signature } : {}),
    members: members.map(({ id, heroId, heroName, metric }) => ({ id, heroId, heroName, metric })),
    outcome,
  };
}
