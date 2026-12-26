/**
 * @file 阵容文档递归结构校验与 activeVariantId 归一化：拦截损坏 JSON 致死渲染并给出明确字段诊断。
 */
import {
  LINEUP_CATEGORY_LABELS,
  LINEUP_STAT_META,
  MAIN_ATTR_META,
} from '../model/lineup-constants';
import type { LineupDocument, LineupVariant } from '../model/lineup-types';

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function hasStrings(rec: Record<string, unknown>, keys: readonly string[]): boolean {
  return keys.every((key) => typeof rec[key] === 'string');
}
function isFiniteNum(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}
function isFiniteNumArray(value: unknown, maxLen = 32): value is number[] {
  return Array.isArray(value) && value.length <= maxLen && value.every((n) => isFiniteNum(n));
}
function isValidAiPolicy(value: unknown): boolean {
  return (typeof value === 'string' && VALID_AI_STRINGS.has(value)) || isFiniteNum(value);
}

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
    (value.targetScore != null && !isFiniteNum(value.targetScore)) ||
    (value.highestStat != null &&
      (typeof value.highestStat !== 'string' ||
        !Object.hasOwn(LINEUP_STAT_META, value.highestStat))) ||
    typeof value.sixStarOnly !== 'boolean' ||
    typeof value.maxLevelOnly !== 'boolean' ||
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
      typeof bound.stat !== 'string' ||
      !bound.stat.trim() ||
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

function checkOnmyojiSlot(value: unknown): string | null {
  if (!isRecord(value)) return 'onmyoji 非对象';
  return isFiniteNum(value.roleId) &&
    isFiniteNum(value.star) &&
    isFiniteNum(value.level) &&
    isFiniteNum(value.speed) &&
    isFiniteNumArray(value.skillIds, 16) &&
    isRecord(value.skillLevels) &&
    Object.values(value.skillLevels).every((lv) => isFiniteNum(lv)) &&
    isValidAiPolicy(value.aiSkill) &&
    (value.hunlingId == null || isFiniteNum(value.hunlingId)) &&
    typeof value.hunlingShiny === 'boolean' &&
    isFiniteNumArray(value.hunlingMarks, 16) &&
    typeof value.note === 'string'
    ? null
    : 'onmyoji 字段非法';
}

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
    !isFiniteNumArray(value.skills, 8) ||
    !isValidAiPolicy(value.aiSkill) ||
    !isFiniteNumArray(value.substitutes, 32) ||
    typeof value.note !== 'string'
  )
    return 'slot 字段非法';
  return checkSoulRequirement(value.soul);
}

function isValidRelation(value: unknown): boolean {
  return (
    isRecord(value) &&
    hasStrings(value, ['id', 'leftSlotId', 'rightSlotId', 'stat', 'operator']) &&
    VALID_REL_STATS.has(value.stat as string) &&
    VALID_REL_OPS.has(value.operator as string) &&
    (value.scale === undefined || isFiniteNum(value.scale)) &&
    (value.offset === undefined || isFiniteNum(value.offset)) &&
    (value.label === undefined || typeof value.label === 'string')
  );
}

function isValidFlowStep(value: unknown): boolean {
  return (
    isRecord(value) &&
    hasStrings(value, ['id', 'wave', 'actorSlotId', 'action', 'targetMark', 'condition', 'detail'])
  );
}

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

/** 返回阵容文档的首个结构校验错误说明，完全合法时返回 `null`。 */
export function validateLineupDocumentIssue(value: unknown): string | null {
  if (
    !isRecord(value) ||
    !hasStrings(value, [
      'id',
      'title',
      'category',
      'author',
      'summary',
      'createdAt',
      'updatedAt',
    ]) ||
    !(value.id as string).trim() ||
    !Object.hasOwn(LINEUP_CATEGORY_LABELS, value.category as string) ||
    !isFiniteNum(value.difficulty) ||
    value.difficulty < 1 ||
    value.difficulty > 5 ||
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
/** 递归校验单套阵容文档并将失配的 `activeVariantId` 安全归一化至首个有效档位。 */
export function sanitizeLineupDocument(value: unknown): LineupDocument | null {
  if (validateLineupDocumentIssue(value) !== null) return null;
  const rec = value as Record<string, unknown>;
  const variants = rec.variants as LineupVariant[];
  const activeVariantId =
    typeof rec.activeVariantId === 'string' && variants.some((v) => v.id === rec.activeVariantId)
      ? rec.activeVariantId
      : variants[0].id;
  return { ...(rec as unknown as LineupDocument), activeVariantId, variants };
}
