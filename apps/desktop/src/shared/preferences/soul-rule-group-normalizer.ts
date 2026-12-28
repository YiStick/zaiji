/** @file 御魂规则组跨版本属性键与号位主属性对的无原型归一化工具（供 Schema 校验、v1 迁移、JSON 导入与紧凑水合共享）。 */

/** 号位与规范内部主属性键配对结构。 */
export interface NormalizedSlotMainPair {
  /** 御魂装备号位（1~6）。 */
  slot: number;
  /** 规范英文内部属性键（如 `attackAdditionRate`）。 */
  main: string;
}

/** 全部别名（标准英文键、游戏原版中文名、常用简称及平安志/姝酱下划线键）到规范内部字段的无原型映射表。 */
const SOUL_ATTR_ALIAS_MAP: Readonly<Record<string, string>> = Object.freeze(
  Object.assign(Object.create(null) as Record<string, string>, {
    attackAdditionVal: 'attackAdditionVal',
    attackAdditionRate: 'attackAdditionRate',
    defenseAdditionVal: 'defenseAdditionVal',
    defenseAdditionRate: 'defenseAdditionRate',
    maxHpAdditionVal: 'maxHpAdditionVal',
    maxHpAdditionRate: 'maxHpAdditionRate',
    speedAdditionVal: 'speedAdditionVal',
    critRateAdditionVal: 'critRateAdditionVal',
    critPowerAdditionVal: 'critPowerAdditionVal',
    debuffEnhance: 'debuffEnhance',
    debuffResist: 'debuffResist',
    攻击: 'attackAdditionVal',
    攻击加成: 'attackAdditionRate',
    防御: 'defenseAdditionVal',
    防御加成: 'defenseAdditionRate',
    生命: 'maxHpAdditionVal',
    生命加成: 'maxHpAdditionRate',
    速度: 'speedAdditionVal',
    暴击: 'critRateAdditionVal',
    暴击伤害: 'critPowerAdditionVal',
    爆伤: 'critPowerAdditionVal',
    效果命中: 'debuffEnhance',
    命中: 'debuffEnhance',
    效果抵抗: 'debuffResist',
    抵抗: 'debuffResist',
    attack_flat: 'attackAdditionVal',
    attack_rate: 'attackAdditionRate',
    defense_flat: 'defenseAdditionVal',
    defense_rate: 'defenseAdditionRate',
    hp_flat: 'maxHpAdditionVal',
    hp_rate: 'maxHpAdditionRate',
    speed: 'speedAdditionVal',
    crit_rate: 'critRateAdditionVal',
    crit_damage: 'critPowerAdditionVal',
    effect_hit: 'debuffEnhance',
    effect_resist: 'debuffResist',
  }),
);

/**
 * 将任意历史或外部属性标识归一化为 11 项规范英文内部属性键，阻断原型键穿透。
 * @param raw 原始属性键名或中文词条名。
 * @returns 规范内部属性键；未知或非法类型返回 `null`。
 */
export function normalizeSoulAttrKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed && Object.hasOwn(SOUL_ATTR_ALIAS_MAP, trimmed)
    ? SOUL_ATTR_ALIAS_MAP[trimmed]
    : null;
}

/**
 * 解析旧版 v1 `"slot:attr"` 字符串形式的号位主属性对（兼容 18~20 字符英文长键与中文名）。
 * @param raw 旧版号位主属性字符串，如 `"2:attackAdditionRate"` 或 `"6:暴击伤害"`。
 * @returns 规范 `{ slot, main }` 对象；格式或属性键非法时返回 `null`。
 */
export function parseLegacySlotMainPair(raw: unknown): NormalizedSlotMainPair | null {
  if (typeof raw !== 'string') return null;
  const match = /^([1-6]):([^:\s]{1,32})$/.exec(raw.trim());
  if (!match) return null;
  const main = normalizeSoulAttrKey(match[2]);
  return main ? { slot: Number(match[1]), main } : null;
}

/**
 * 将单条号位主属性项（旧版 `"slot:attr"` 字符串或 `{ slot, main }` 对象）归一化为规范结构。
 * @param item 未知号位主属性条目。
 * @returns 规范 `{ slot, main }` 对象；非法项返回 `null`。
 */
export function normalizeSingleSlotMainPair(item: unknown): NormalizedSlotMainPair | null {
  if (typeof item === 'string') return parseLegacySlotMainPair(item);
  if (typeof item !== 'object' || item === null || Array.isArray(item)) return null;
  const rec = item as Record<string, unknown>;
  const slot = rec.slot;
  if (typeof slot !== 'number' || !Number.isInteger(slot) || slot < 1 || slot > 6) return null;
  const main = normalizeSoulAttrKey(rec.main);
  return main ? { slot, main } : null;
}

/**
 * 归一化并去重属性键数组。
 * @param list 原始属性列表。
 * @param exclude 可选排除集合（如从一般副属性中剔除已列入核心副属性的键）。
 * @returns 去重后的规范英文属性键数组。
 */
function normalizeAttrList(list: unknown, exclude?: ReadonlySet<string>): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const key = normalizeSoulAttrKey(item);
    if (!key || seen.has(key) || exclude?.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

/**
 * 将单条御魂规则组中的所有历史字符串号位对与中文/别名属性键统一归一化为 v2 规范结构。
 * 保持原对象属性插入顺序不变，确保与静态 78 套目录规则的紧凑增量序列化比较完全同构。
 * @param group 待归一化的规则组对象。
 * @returns 归一化后的新规则组副本。
 */
export function normalizeSoulRuleGroup<T extends object>(group: T): T {
  const rec = group as Record<string, unknown>;
  const setNames = Array.isArray(rec.setNames)
    ? rec.setNames
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter((item) => item.length > 0)
    : [];
  const pairSeen = new Set<string>();
  const slotMainPairs: NormalizedSlotMainPair[] = [];
  for (const item of Array.isArray(rec.slotMainPairs) ? rec.slotMainPairs : []) {
    const pair = normalizeSingleSlotMainPair(item);
    if (!pair) continue;
    const sig = `${pair.slot}:${pair.main}`;
    if (pairSeen.has(sig)) continue;
    pairSeen.add(sig);
    slotMainPairs.push(pair);
  }
  const coreSubstats = normalizeAttrList(rec.coreSubstats);
  const coreSet = new Set(coreSubstats);
  return {
    ...group,
    setNames,
    slotMainPairs,
    innateStats: normalizeAttrList(rec.innateStats),
    coreSubstats,
    generalSubstats: normalizeAttrList(rec.generalSubstats, coreSet),
    requiredAllSubstats: normalizeAttrList(rec.requiredAllSubstats),
    forbiddenSubstats: normalizeAttrList(rec.forbiddenSubstats),
  };
}
