/** @file 最后一次计算的纯业务契约、严格校验和序列化副本。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import type { PanelStats } from './panel';
import { metrics } from './config';
import { maximumSearchResults } from './search-ranking';
import type { Metric, SearchOutcome, SearchResult } from './search-types';

/** 持久化键只包含本地最后一次计算，不写入账号快照数据库。 */
export const resultCacheKey = 'soul-calculator:last-result:v1';
/** 已完成任务及当时的口径，后续编辑不得改写这些字段。 */
export interface CachedCalculation {
  /** 缓存协议版本。 */
  version: 1;
  /** 计算时间、原账号、式神与目标。 */
  computedAt: string;
  accountLabel: string;
  heroLabel: string;
  metric: Metric;
  /** 条件签名用于提示当前表单是否已经改变。 */
  signature: string;
  /** 当时的条件摘要。 */
  conditions: string[];
  /** 原始精度的计算结果。 */
  outcome: SearchOutcome;
}
/** 通用字段访问只用于已确认的对象。@param value 未知输入。@returns 对象或空。 */
function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
/** 校验有限非负数。@param value 未知输入。@returns 是否合法。 */
function nonnegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}
/** 检查属性映射。@param value 缓存字段。@returns 是否可用于御魂展示。 */
function attributes(value: unknown): boolean {
  const object = record(value);
  return (
    object !== null &&
    Object.values(object).every((item) => typeof item === 'number' && Number.isFinite(item))
  );
}
/** 校验单个结果，避免旧缓存或恶意字段造成页面崩溃。@param value 缓存条目。@returns 是否合法。 */
function validResult(value: unknown): value is SearchResult {
  const item = record(value);
  const panel = record(item?.panel);
  return (
    !!item &&
    !!panel &&
    ['attack', 'hp', 'defense', 'speed', 'crit', 'critDamage', 'effectHit', 'effectResist'].every(
      (key) => nonnegative(panel[key]),
    ) &&
    nonnegative(item.value) &&
    (item.damageMultiplier == null || nonnegative(item.damageMultiplier)) &&
    Array.isArray(item.pieces) &&
    item.pieces.length === 6 &&
    item.pieces.every((raw) => {
      const soul = record(raw);
      return (
        !!soul &&
        nonnegative(soul.equipId) &&
        (typeof soul.suitId === 'string' || nonnegative(soul.suitId)) &&
        (soul.uid == null || typeof soul.uid === 'string' || typeof soul.uid === 'number') &&
        (soul.name == null || typeof soul.name === 'string') &&
        (soul.strongLevel == null || nonnegative(soul.strongLevel)) &&
        (soul.singleAttr == null || nonnegative(soul.singleAttr)) &&
        attributes(soul.baseAttrs) &&
        (soul.randomAttrs == null || attributes(soul.randomAttrs))
      );
    })
  );
}
/** 解码外部缓存。@param value JSON 输入。@returns 合法缓存或空。 */
export function decodeCachedCalculation(value: unknown): CachedCalculation | null {
  const item = record(value);
  const outcome = record(item?.outcome);
  if (
    !item ||
    !outcome ||
    item.version !== 1 ||
    !['computedAt', 'accountLabel', 'heroLabel', 'signature'].every(
      (key) => typeof item[key] === 'string',
    ) ||
    !metrics.some((metric) => metric.key === item.metric) ||
    !Array.isArray(item.conditions) ||
    item.conditions.length > 50 ||
    !item.conditions.every((condition) => typeof condition === 'string') ||
    !nonnegative(outcome.checked) ||
    !nonnegative(outcome.incomplete) ||
    typeof outcome.truncated !== 'boolean' ||
    !Array.isArray(outcome.results) ||
    outcome.results.length > maximumSearchResults ||
    !outcome.results.every(validResult)
  )
    return null;
  /** 最高方案总是由已校验列表重建，忽略冗余的单套字段。 */
  const results = outcome.results as SearchResult[];
  return {
    ...item,
    outcome: { ...outcome, result: results[0] ?? null, results },
  } as unknown as CachedCalculation;
}
/** 复制已完成结果，原始精度保持不变。@param outcome 已完成结果。@returns 含六件御魂的可序列化副本。 */
export function cacheableOutcome(outcome: SearchOutcome): SearchOutcome {
  /** UID、属性和强化记录保留，展示仍使用统一御魂组件。 */
  const results = (outcome.results ?? (outcome.result ? [outcome.result] : [])).map((result) => ({
    ...result,
    panel: { ...result.panel } as PanelStats,
    pieces: result.pieces.map((piece): SoulRecord => ({ ...piece })),
  }));
  return { ...outcome, results, result: results[0] ?? null };
}
