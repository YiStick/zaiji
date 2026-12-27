/** @file 提供 `#TA#` 式神御魂条件子数组（slot[5]）的双向映射，覆盖套装、两件套效果、主属性与双边上下限。 */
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

const VALID_TWO_PIECE = new Set<number>([0, 1, 2, 4, 5, 6, 7]);
const CODE_TO_STAT = new Map<number, LineupStatKey>(
  (Object.entries(LINEUP_STAT_META) as Array<[LineupStatKey, { taCode: number }]>).map(([k, m]) => [
    m.taCode,
    k,
  ]),
);
const CODE_TO_MAIN_ATTR = new Map<number, SoulMainAttrKey>(
  MAIN_ATTR_META.map((item) => [item.taCode, item.key]),
);
const MAIN_ATTR_TO_CODE = new Map<SoulMainAttrKey, number>(
  MAIN_ATTR_META.map((item) => [item.key, item.taCode]),
);
const asFinite = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;

/** 读取整数或回退值。 */
export function asTaInt(value: MsgPackValue | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : fallback;
}

/** 还原 `#TA#` 正整数短套装编号为完整 300xxx 编号；`<= 0`（如 v5 空位占位符 `0`）返回空串。 */
export function expandTaSuitId(raw: number): string {
  const code = Number.isFinite(raw) ? Math.trunc(raw) : 0;
  return code <= 0 ? '' : code < 1000 ? String(300000 + code) : String(code);
}

/** 从 `#TA#` 套装槽位（子数组 `[19]` 或 v5 标量 `19` / `0`）提取有效正整数套装编号，空位返回 `null`。 */
function decodeTaSuitSlot(slot: MsgPackValue | undefined): string | null {
  const raw = Array.isArray(slot) ? slot[0] : slot;
  return typeof raw === 'number' ? expandTaSuitId(raw) || null : null;
}

/** 压缩完整 300xxx 御魂套装编号为 `#TA#` 短整数。 */
export function compactTaSuitId(suitId: string): number {
  const num = Number(suitId);
  return !Number.isInteger(num) || num <= 0
    ? 0
    : num >= 300000 && num < 301000
      ? num - 300000
      : num;
}

/** 解析单个 `#TA#` 号位主属性枚举数组为去重内部主属性键列表。 */
function decodeMainList(raw: MsgPackValue | undefined): SoulMainAttrKey[] {
  if (!Array.isArray(raw)) return [];
  const result: SoulMainAttrKey[] = [];
  for (const item of raw) {
    const mapped = typeof item === 'number' ? CODE_TO_MAIN_ATTR.get(Math.trunc(item)) : undefined;
    if (mapped && !result.includes(mapped)) result.push(mapped);
  }
  return result;
}

/** 解析 `#TA#` 扩展额外属性、目标评分与最高属性提示（Map 形态 `raw[5]`）。 */
function decodeTaExtraField(raw: MsgPackValue | undefined) {
  if (!(raw instanceof Map)) {
    return { extra: {} as ExtraAttrBonus, targetScore: null, highestStat: null };
  }
  const r = (k: number): number | undefined => asFinite(raw.get(k)) ?? undefined;
  const hc = r(6);
  return {
    extra: { attackRate: r(1), attackFlat: r(2), crit: r(3), critDamage: r(4) } as ExtraAttrBonus,
    targetScore: r(5) ?? null,
    highestStat: hc !== undefined ? (CODE_TO_STAT.get(hc) ?? null) : null,
  };
}

/** 解析 `#TA#` 双边属性区间列表（`raw[3]`）与 v5 位置式暴击/速度区间（数组形态 `raw[5]`）。 */
function decodeTaBounds(
  rawBounds: MsgPackValue | undefined,
  rawV5: MsgPackValue | undefined,
): StatBound[] {
  const bounds: StatBound[] = [];
  if (Array.isArray(rawBounds)) {
    for (const item of rawBounds) {
      if (!Array.isArray(item) || item.length < 3 || typeof item[0] !== 'number') continue;
      const stat = CODE_TO_STAT.get(Math.trunc(item[0]));
      if (stat) bounds.push({ stat, min: asFinite(item[1]), max: asFinite(item[2]) });
    }
  }
  if (Array.isArray(rawV5)) {
    for (const [idx, stat] of [
      [1, 'crit'],
      [6, 'speed'],
    ] as const) {
      const pair = rawV5[idx];
      if (!Array.isArray(pair) || pair.length < 2) continue;
      const [min, max] = [asFinite(pair[0]), asFinite(pair[1])];
      if (min !== null || max !== null) bounds.push({ stat, min, max });
    }
  }
  return bounds;
}

/** 解码式神槽位中的御魂条件子数组（slot[5]）。 */
export function decodeTaSoulConfig(raw: MsgPackValue | undefined): SlotSoulRequirement {
  const base = createDefaultSoulRequirement();
  if (raw === null || raw === undefined) return { ...base, enabled: false, pattern: 'none' };
  if (!Array.isArray(raw)) return base;
  const rawMetric = asTaInt(raw[1], 1);
  const suits: MsgPackValue[] = Array.isArray(raw[4]) ? raw[4] : [];
  const mainSetId =
    Array.isArray(suits[0]) || suits.length >= 3 ? decodeTaSuitSlot(suits[0]) : null;
  let subSetId: string | null = null;
  let thirdSetId: string | null = null;
  let twoPieceEffect: TwoPieceEffectCode | null = null;
  let pattern: SlotSoulRequirement['pattern'] = mainSetId
    ? '4+2'
    : suits.length > 0 && Array.isArray(suits[0])
      ? 'broken'
      : 'none';
  if (suits.length >= 3) {
    subSetId = decodeTaSuitSlot(suits[1]);
    thirdSetId = decodeTaSuitSlot(suits[2]);
    pattern =
      mainSetId && subSetId && thirdSetId
        ? '2+2+2'
        : mainSetId
          ? '4+2'
          : subSetId
            ? 'boss2'
            : 'broken';
  } else if (typeof suits[1] === 'number' && VALID_TWO_PIECE.has(suits[1])) {
    twoPieceEffect = suits[1] as TwoPieceEffectCode;
    pattern = mainSetId ? '4+effect' : 'broken';
  } else if (Array.isArray(suits[1])) {
    subSetId = decodeTaSuitSlot(suits[1]);
    if (mainSetId) pattern = '4+2';
    else if (subSetId) pattern = 'boss2';
  }
  const main246 = Array.isArray(raw[6]) ? raw[6] : [];
  return {
    ...base,
    enabled: true,
    pattern,
    mainSetId,
    subSetId,
    thirdSetId,
    twoPieceEffect,
    metricId: (rawMetric >= 1 && rawMetric <= 12 ? rawMetric : 1) as TaMetricId,
    bounds: decodeTaBounds(raw[3], raw[5]),
    ...decodeTaExtraField(raw[5]),
    main2: decodeMainList(main246[0]),
    main4: decodeMainList(main246[1]),
    main6: decodeMainList(main246[2]),
    sixStarOnly: asTaInt(raw[0], 1) !== 0,
    maxLevelOnly: asTaInt(raw[2], 1) !== 0,
  };
}

/** 编码式神御魂条件为 `#TA#` 子数组（严格按 `soul.pattern` 约束主/副套装槽位，防散件/首领2残留主套突变）。 */
export function encodeTaSoulConfig(soul: SlotSoulRequirement): MsgPackValue {
  if (!soul.enabled || soul.pattern === 'none') return null;
  const bilateralBounds: MsgPackValue[] = soul.bounds.flatMap((b) =>
    b.min !== null && b.max !== null && Object.hasOwn(LINEUP_STAT_META, b.stat)
      ? [[LINEUP_STAT_META[b.stat as LineupStatKey].taCode, b.min, b.max]]
      : [],
  );
  const useMain = soul.pattern !== 'broken' && soul.pattern !== 'boss2';
  const useSub = soul.pattern === '4+2' || soul.pattern === 'boss2' || soul.pattern === '2+2+2';
  const mainCodes =
    useMain && soul.mainSetId ? [compactTaSuitId(soul.mainSetId)].filter((n) => n > 0) : [];
  const subCode = useSub && soul.subSetId ? compactTaSuitId(soul.subSetId) : 0;
  const subSpec: MsgPackValue =
    soul.pattern === '4+effect' && soul.twoPieceEffect !== null
      ? soul.twoPieceEffect
      : subCode > 0
        ? [subCode]
        : null;
  const extraMap = new Map<MsgPackKey, MsgPackValue>();
  if (soul.extra.attackRate) extraMap.set(1, soul.extra.attackRate);
  if (soul.extra.attackFlat) extraMap.set(2, soul.extra.attackFlat);
  if (soul.extra.crit) extraMap.set(3, soul.extra.crit);
  if (soul.extra.critDamage) extraMap.set(4, soul.extra.critDamage);
  if (asFinite(soul.targetScore) !== null) extraMap.set(5, soul.targetScore as number);
  if (soul.highestStat != null && Object.hasOwn(LINEUP_STAT_META, soul.highestStat)) {
    extraMap.set(6, LINEUP_STAT_META[soul.highestStat].taCode);
  }
  const encMain = (list: readonly SoulMainAttrKey[]): number[] =>
    list.map((k) => MAIN_ATTR_TO_CODE.get(k)).filter((v): v is number => v !== undefined);
  return [
    soul.sixStarOnly ? 1 : 0,
    soul.metricId,
    soul.maxLevelOnly ? 1 : 0,
    bilateralBounds,
    [mainCodes, subSpec],
    extraMap.size > 0 ? extraMap : null,
    [encMain(soul.main2), encMain(soul.main4), encMain(soul.main6)],
  ];
}
