/** @file 阵容文档递归结构校验与 activeVariantId 归一化：拦截损坏 JSON 致死渲染并给出明确字段诊断。 */
import { getSoulMetricMeta } from '../../../shared/model/soul-metric-catalog';
import type { SoulMetricKey } from '../../../shared/model/soul-metric-catalog';
import {
  LINEUP_CATEGORY_LABELS,
  LINEUP_STAT_META,
  MAIN_ATTR_META,
  MAX_LINEUP_DIFFICULTY,
  MAX_LINEUP_SLOT_SKILLS,
} from '../model/lineup-constants';
import type { LineupDocument } from '../model/lineup-types';
import { cloneValidatedLineupDocument } from './lineup-document-clean';

const VALID_PATTERNS = new Set(['4+2', '4+effect', 'boss2', '2+2+2', 'broken', 'none']);
const VALID_TWO_PIECE_CODES = new Set([0, 1, 2, 4, 5, 6, 7]);
const VALID_MAIN_KEYS = new Set<string>(MAIN_ATTR_META.map((item) => item.key));
const VALID_AI_STRINGS = new Set(['auto', 's1', 's2', 's3', 's4']);
const VALID_REL_STATS = new Set(['speed', 'attack', 'hp', 'defense', 'critDamage']);
const VALID_REL_OPS = new Set(['gt', 'gte', 'lt', 'lte']);
const EXTRA_KEYS =
  'attackRate,attackFlat,crit,critDamage,hpRate,hpFlat,defenseRate,defenseFlat,speed,effectHit,effectResist'.split(
    ',',
  );

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const hasStrings = (rec: Record<string, unknown>, keys: readonly string[]): boolean =>
  keys.every((k) => typeof rec[k] === 'string');
const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isFiniteNumArray = (v: unknown, maxLen = 32): v is number[] =>
  Array.isArray(v) && v.length <= maxLen && v.every(isFiniteNum);
const isValidAiPolicy = (v: unknown): boolean =>
  (typeof v === 'string' && VALID_AI_STRINGS.has(v)) || isFiniteNum(v);
const isValidMetricKey = (v: unknown): v is SoulMetricKey =>
  typeof v === 'string' && getSoulMetricMeta(v as SoulMetricKey) !== undefined;

/** 递归校验式神槽位的御魂条件对象（含可选计算指标与增伤口径）。 */
function checkSoulRequirement(value: unknown): string | null {
  if (!isRecord(value)) return 'soul 非对象';
  if (
    typeof value.enabled !== 'boolean' ||
    typeof value.pattern !== 'string' ||
    !VALID_PATTERNS.has(value.pattern) ||
    (value.mainSetId != null && typeof value.mainSetId !== 'string') ||
    (value.subSetId != null && typeof value.subSetId !== 'string') ||
    (value.thirdSetId != null && typeof value.thirdSetId !== 'string') ||
    (value.twoPieceEffect != null &&
      (!isFiniteNum(value.twoPieceEffect) || !VALID_TWO_PIECE_CODES.has(value.twoPieceEffect))) ||
    !isFiniteNum(value.metricId) ||
    value.metricId < 1 ||
    value.metricId > 12 ||
    (value.calculatorMetric !== undefined && !isValidMetricKey(value.calculatorMetric)) ||
    (value.targetScore != null && !isFiniteNum(value.targetScore)) ||
    (value.highestStat != null &&
      (typeof value.highestStat !== 'string' ||
        !Object.hasOwn(LINEUP_STAT_META, value.highestStat))) ||
    (value.damageBonusMode !== undefined &&
      value.damageBonusMode !== 'panel' &&
      value.damageBonusMode !== 'with-set-bonus') ||
    (value.kyokotsuOrbs !== undefined &&
      (!isFiniteNum(value.kyokotsuOrbs) || value.kyokotsuOrbs < 0 || value.kyokotsuOrbs > 8)) ||
    typeof value.sixStarOnly !== 'boolean' ||
    typeof value.maxLevelOnly !== 'boolean' ||
    (value.unequippedOnly !== undefined && typeof value.unequippedOnly !== 'boolean') ||
    (value.excludeOccupied !== undefined && typeof value.excludeOccupied !== 'boolean') ||
    !Array.isArray(value.bounds) ||
    !isRecord(value.extra)
  )
    return 'soul 基础字段非法';
  for (const posKey of ['main2', 'main4', 'main6'] as const) {
    const arr = value[posKey];
    if (!Array.isArray(arr) || arr.some((k) => typeof k !== 'string' || !VALID_MAIN_KEYS.has(k)))
      return `soul.${posKey} 非法`;
  }
  for (const bound of value.bounds) {
    if (
      !isRecord(bound) ||
      !isValidMetricKey(bound.stat) ||
      (bound.min != null && !isFiniteNum(bound.min)) ||
      (bound.max != null && !isFiniteNum(bound.max))
    )
      return 'soul.bounds 非法';
  }
  const extra = value.extra;
  return EXTRA_KEYS.every((k) => extra[k] === undefined || isFiniteNum(extra[k]))
    ? null
    : 'soul.extra 非法';
}

/** 校验阴阳师与契灵槽位对象。 */
function checkOnmyojiSlot(value: unknown): string | null {
  if (!isRecord(value)) return 'onmyoji 非对象';
  return isFiniteNum(value.roleId) &&
    isFiniteNum(value.star) &&
    isFiniteNum(value.level) &&
    isFiniteNum(value.speed) &&
    isFiniteNumArray(value.skillIds, 16) &&
    isRecord(value.skillLevels) &&
    Object.values(value.skillLevels).every(isFiniteNum) &&
    isValidAiPolicy(value.aiSkill) &&
    (value.hunlingId == null || isFiniteNum(value.hunlingId)) &&
    typeof value.hunlingShiny === 'boolean' &&
    isFiniteNumArray(value.hunlingMarks, 16) &&
    typeof value.note === 'string'
    ? null
    : 'onmyoji 字段非法';
}

/** 校验单个式神槽位对象及其御魂要求。 */
function checkShikigamiSlot(value: unknown): string | null {
  if (!isRecord(value)) return 'slot 非对象';
  if (
    typeof value.id !== 'string' ||
    !value.id.trim() ||
    (value.heroId !== null && !isFiniteNum(value.heroId)) ||
    typeof value.alias !== 'string' ||
    !isFiniteNum(value.star) ||
    !isFiniteNum(value.level) ||
    typeof value.awake !== 'boolean' ||
    !isFiniteNumArray(value.skills, MAX_LINEUP_SLOT_SKILLS) ||
    !isValidAiPolicy(value.aiSkill) ||
    !isFiniteNumArray(value.substitutes, 32) ||
    typeof value.note !== 'string'
  )
    return 'slot 字段非法';
  return checkSoulRequirement(value.soul);
}

const isValidRelation = (v: unknown): boolean =>
  isRecord(v) &&
  hasStrings(v, ['id', 'leftSlotId', 'rightSlotId', 'stat', 'operator']) &&
  VALID_REL_STATS.has(v.stat as string) &&
  VALID_REL_OPS.has(v.operator as string) &&
  (v.scale === undefined || isFiniteNum(v.scale)) &&
  (v.offset === undefined || isFiniteNum(v.offset)) &&
  (v.label === undefined || typeof v.label === 'string');

const isValidFlowStep = (v: unknown): boolean =>
  isRecord(v) &&
  hasStrings(v, ['id', 'wave', 'actorSlotId', 'action', 'targetMark', 'condition', 'detail']);

/** 校验单个阵容档位的全部槽位、关系与流程节点。 */
function checkVariant(value: unknown): string | null {
  if (
    !isRecord(value) ||
    !hasStrings(value, ['id', 'name', 'tag', 'officialLongCode', 'officialShortCode']) ||
    !(value.id as string).trim() ||
    (value.preferredCopyTrack !== 'long' && value.preferredCopyTrack !== 'short') ||
    !Array.isArray(value.slots) ||
    value.slots.length < 1 ||
    value.slots.length > 5 ||
    !Array.isArray(value.relations) ||
    !value.relations.every(isValidRelation) ||
    !Array.isArray(value.flowSteps) ||
    !value.flowSteps.every(isValidFlowStep)
  )
    return 'variant 结构非法';
  const onmErr = checkOnmyojiSlot(value.onmyoji);
  if (onmErr) return onmErr;
  for (const slot of value.slots) {
    const slotErr = checkShikigamiSlot(slot);
    if (slotErr) return slotErr;
  }
  return null;
}

const TOP_STR_KEYS = ['id', 'title', 'category', 'author', 'summary', 'createdAt', 'updatedAt'];

/** 返回阵容文档的首个结构校验错误说明，完全合法时返回 `null`。 */
export function validateLineupDocumentIssue(value: unknown): string | null {
  if (
    !isRecord(value) ||
    !hasStrings(value, TOP_STR_KEYS) ||
    !(value.id as string).trim() ||
    !Object.hasOwn(LINEUP_CATEGORY_LABELS, value.category as string) ||
    !isFiniteNum(value.difficulty) ||
    value.difficulty < 1 ||
    value.difficulty > MAX_LINEUP_DIFFICULTY ||
    typeof value.starred !== 'boolean' ||
    !Array.isArray(value.variants) ||
    value.variants.length === 0
  )
    return '文档顶层字段非法';
  for (const v of value.variants) {
    const err = checkVariant(v);
    if (err) return err;
  }
  return null;
}

/** 递归校验单套阵容文档、按白名单深拷贝字段、清洗 `taPreservedMeta` 并归一化 `activeVariantId`。 */
export function sanitizeLineupDocument(value: unknown): LineupDocument | null {
  return validateLineupDocumentIssue(value) === null
    ? cloneValidatedLineupDocument(value as LineupDocument)
    : null;
}
