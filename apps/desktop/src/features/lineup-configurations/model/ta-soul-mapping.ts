/**
 * @file 提供 `#TA#` 式神御魂条件子数组（slot[5]）的双向映射，覆盖套装、两件套效果、主属性与双边上下限。
 */
import { LINEUP_STAT_META, MAIN_ATTR_META, createDefaultSoulRequirement } from './lineup-constants';
import type {
  ExtraAttrBonus,
  LineupStatKey,
  SlotSoulRequirement,
  SoulMainAttrKey,
  StatBound,
  TaMetricId,
  TwoPieceEffectCode,
} from './lineup-types';
import type { MsgPackKey, MsgPackValue } from './ta-msgpack';

/** 合法的两件套属性效果枚举集合。 */
const VALID_TWO_PIECE = new Set<number>([0, 1, 2, 4, 5, 6, 7]);
/** `#TA#` 属性枚举反查表（代码 -> 内部属性键）。 */
const CODE_TO_STAT = new Map<number, LineupStatKey>(
  (Object.entries(LINEUP_STAT_META) as Array<[LineupStatKey, { taCode: number }]>).map(
    ([key, meta]) => [meta.taCode, key],
  ),
);
/** `#TA#` 主属性枚举反查表（代码 -> 内部主属性键）。 */
const CODE_TO_MAIN_ATTR = new Map<number, SoulMainAttrKey>(
  MAIN_ATTR_META.map((item) => [item.taCode, item.key]),
);
/** 内部主属性键到 `#TA#` 代码映射表。 */
const MAIN_ATTR_TO_CODE = new Map<SoulMainAttrKey, number>(
  MAIN_ATTR_META.map((item) => [item.key, item.taCode]),
);

/** 读取整数或回退值。@param value 待检值。@param fallback 回退值。@returns 安全整数。 */
export function asTaInt(value: MsgPackValue | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : fallback;
}

/** 还原 `#TA#` 短套装编号为完整 300xxx 编号。@param raw 原生编号。@returns 完整套装字符串。 */
export function expandTaSuitId(raw: number): string {
  return raw > 0 && raw < 1000 ? String(300000 + raw) : String(raw);
}

/** 压缩完整 300xxx 御魂套装编号为 `#TA#` 短整数。@param suitId 套装编号字符串。@returns 整数编号。 */
export function compactTaSuitId(suitId: string): number {
  const num = Number(suitId);
  if (!Number.isInteger(num) || num <= 0) return 0;
  return num >= 300000 && num < 301000 ? num - 300000 : num;
}

/** 解析单个 `#TA#` 主属性代码数组。@param raw 原始代码列表。@returns 主属性键数组。 */
function decodeMainList(raw: MsgPackValue | undefined): SoulMainAttrKey[] {
  if (!Array.isArray(raw)) return [];
  const result: SoulMainAttrKey[] = [];
  for (const item of raw) {
    if (typeof item === 'number') {
      const mapped = CODE_TO_MAIN_ATTR.get(Math.trunc(item));
      if (mapped && !result.includes(mapped)) result.push(mapped);
    }
  }
  return result;
}

/** 解析 `#TA#` 扩展额外属性与目标评分字段（索引 5）。@param raw 原始字段。@returns 解析结果。 */
function decodeTaExtraField(raw: MsgPackValue | undefined): {
  readonly extra: ExtraAttrBonus;
  readonly targetScore: number | null;
  readonly highestStat: LineupStatKey | null;
} {
  if (!(raw instanceof Map)) return { extra: {}, targetScore: null, highestStat: null };
  const readNum = (key: number): number | undefined => {
    const val = raw.get(key);
    return typeof val === 'number' && Number.isFinite(val) ? val : undefined;
  };
  const highestCode = readNum(6);
  return {
    extra: {
      attackRate: readNum(1),
      attackFlat: readNum(2),
      crit: readNum(3),
      critDamage: readNum(4),
    },
    targetScore: readNum(5) ?? null,
    highestStat: highestCode !== undefined ? (CODE_TO_STAT.get(highestCode) ?? null) : null,
  };
}

/** 实证核实的 v5 位置式上下限数组（raw[5]）索引映射：1=暴击，6=速度。 */
const V5_BOUNDS_INDEX_TO_STAT: ReadonlyArray<readonly [number, LineupStatKey]> = [
  [1, 'crit'],
  [6, 'speed'],
];

/** 从 v5 位置式上下限数组提取已核实的属性区间。@param raw 原始数组。@param out 目标上下限列表。 */
function appendV5PositionalBounds(raw: readonly MsgPackValue[], out: StatBound[]): void {
  for (const [idx, stat] of V5_BOUNDS_INDEX_TO_STAT) {
    const pair = raw[idx];
    if (!Array.isArray(pair) || pair.length < 2) continue;
    const min = typeof pair[0] === 'number' && Number.isFinite(pair[0]) ? pair[0] : null;
    const max = typeof pair[1] === 'number' && Number.isFinite(pair[1]) ? pair[1] : null;
    if (min !== null || max !== null) out.push({ stat, min, max });
  }
}

/** 解码式神槽位中的御魂条件子数组（slot[5]）。@param raw 原始子数组或 null。@returns 结构化御魂条件。 */
export function decodeTaSoulConfig(raw: MsgPackValue | undefined): SlotSoulRequirement {
  const base = createDefaultSoulRequirement();
  if (raw === null || raw === undefined) return { ...base, enabled: false, pattern: 'none' };
  if (!Array.isArray(raw)) return base;
  /** raw[0] 对应仅六星标记；只要 slot[5] 为数组即代表已启用御魂配置。 */
  const sixStarOnly = asTaInt(raw[0], 1) !== 0;
  const rawMetric = asTaInt(raw[1], 1);
  const metricId = (rawMetric >= 1 && rawMetric <= 12 ? rawMetric : 1) as TaMetricId;
  const maxLevelOnly = asTaInt(raw[2], 1) !== 0;
  const bounds: StatBound[] = [];
  if (Array.isArray(raw[3])) {
    for (const item of raw[3]) {
      if (!Array.isArray(item) || item.length < 3 || typeof item[0] !== 'number') continue;
      const stat = CODE_TO_STAT.get(Math.trunc(item[0]));
      if (!stat) continue;
      const min = typeof item[1] === 'number' && Number.isFinite(item[1]) ? item[1] : null;
      const max = typeof item[2] === 'number' && Number.isFinite(item[2]) ? item[2] : null;
      bounds.push({ stat, min, max });
    }
  }
  if (Array.isArray(raw[5])) appendV5PositionalBounds(raw[5], bounds);
  const suits = Array.isArray(raw[4]) ? raw[4] : [];
  const mainList = Array.isArray(suits[0]) ? suits[0] : [];
  const mainSetId = typeof mainList[0] === 'number' ? expandTaSuitId(mainList[0]) : null;
  let subSetId: string | null = null;
  let thirdSetId: string | null = null;
  let twoPieceEffect: TwoPieceEffectCode | null = null;
  let pattern: SlotSoulRequirement['pattern'] = mainSetId ? 'broken' : 'none';
  if (suits.length >= 3) {
    /** v5 实证 3 元素套装数组：[主套/0, 副套/0, 第三套/0]，0 表示未指定。 */
    if (Array.isArray(suits[1]) && typeof suits[1][0] === 'number') {
      subSetId = expandTaSuitId(suits[1][0]);
    }
    if (Array.isArray(suits[2]) && typeof suits[2][0] === 'number') {
      thirdSetId = expandTaSuitId(suits[2][0]);
    }
    if (mainSetId && subSetId && thirdSetId) pattern = '2+2+2';
    else if (mainSetId) pattern = '4+2';
    else if (subSetId) pattern = 'boss2';
    else pattern = 'broken';
  } else if (typeof suits[1] === 'number' && VALID_TWO_PIECE.has(suits[1])) {
    twoPieceEffect = suits[1] as TwoPieceEffectCode;
    pattern = mainSetId ? '4+effect' : 'broken';
  } else if (Array.isArray(suits[1]) && typeof suits[1][0] === 'number') {
    subSetId = expandTaSuitId(suits[1][0]);
    pattern = mainSetId ? '4+2' : 'boss2';
  }
  const extraParsed = decodeTaExtraField(raw[5]);
  const main246 = Array.isArray(raw[6]) ? raw[6] : [];
  return {
    ...base,
    enabled: true,
    pattern,
    mainSetId,
    subSetId,
    thirdSetId,
    twoPieceEffect,
    metricId,
    bounds,
    extra: extraParsed.extra,
    targetScore: extraParsed.targetScore,
    highestStat: extraParsed.highestStat,
    main2: decodeMainList(main246[0]),
    main4: decodeMainList(main246[1]),
    main6: decodeMainList(main246[2]),
    sixStarOnly,
    maxLevelOnly,
  };
}

/** 编码式神御魂条件为 `#TA#` 子数组。@param soul 御魂配置。@returns MsgPack 数组或 null。 */
export function encodeTaSoulConfig(soul: SlotSoulRequirement): MsgPackValue {
  if (!soul.enabled || soul.pattern === 'none') return null;
  const bilateralBounds: MsgPackValue[] = [];
  for (const bound of soul.bounds) {
    if (bound.min !== null && bound.max !== null && Object.hasOwn(LINEUP_STAT_META, bound.stat)) {
      bilateralBounds.push([
        LINEUP_STAT_META[bound.stat as LineupStatKey].taCode,
        bound.min,
        bound.max,
      ]);
    }
  }
  const mainCodes = soul.mainSetId ? [compactTaSuitId(soul.mainSetId)].filter((n) => n > 0) : [];
  let subSpec: MsgPackValue = null;
  if (soul.pattern === '4+effect' && soul.twoPieceEffect !== null) {
    subSpec = soul.twoPieceEffect;
  } else if (soul.subSetId) {
    const subCode = compactTaSuitId(soul.subSetId);
    subSpec = subCode > 0 ? [subCode] : null;
  }
  const extraMap = new Map<MsgPackKey, MsgPackValue>();
  if (soul.extra.attackRate) extraMap.set(1, soul.extra.attackRate);
  if (soul.extra.attackFlat) extraMap.set(2, soul.extra.attackFlat);
  if (soul.extra.crit) extraMap.set(3, soul.extra.crit);
  if (soul.extra.critDamage) extraMap.set(4, soul.extra.critDamage);
  if (typeof soul.targetScore === 'number' && Number.isFinite(soul.targetScore))
    extraMap.set(5, soul.targetScore);
  if (soul.highestStat != null && Object.hasOwn(LINEUP_STAT_META, soul.highestStat))
    extraMap.set(6, LINEUP_STAT_META[soul.highestStat].taCode);
  const encodeMain = (list: readonly SoulMainAttrKey[]): number[] =>
    list.map((key) => MAIN_ATTR_TO_CODE.get(key)).filter((v): v is number => v !== undefined);
  return [
    soul.sixStarOnly ? 1 : 0,
    soul.metricId,
    soul.maxLevelOnly ? 1 : 0,
    bilateralBounds,
    [mainCodes, subSpec],
    extraMap.size > 0 ? extraMap : null,
    [encodeMain(soul.main2), encodeMain(soul.main4), encodeMain(soul.main6)],
  ];
}
