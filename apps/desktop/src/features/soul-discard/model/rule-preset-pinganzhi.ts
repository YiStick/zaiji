/** @file 将平安志 `yys-rule-preset` JSON 规则无截断转换为崽记 v2 可视化规则方案（上限 600 条）。 */
import { MAX_SOUL_RULE_GROUPS } from '../../../shared/preferences/soul-rule-presets-schema';
import { DEFAULT_UPGRADE_POLICY } from './rule-preset-builtins';
import { shuAttributeKeys } from './shu-types';
import {
  ALL_SOUL_SET_NAMES,
  type SlotMainPair,
  type SoulRuleGroup,
  type SoulRulePreset,
} from './rule-preset-types';

/** 将平安志属性键映射为崽记原始属性字段名。@param rawKey 原始键。@returns 字段名或 null。 */
function mapPingAnZhiAttr(rawKey: unknown): string | null {
  if (typeof rawKey !== 'string') return null;
  if (Object.hasOwn(shuAttributeKeys, rawKey)) return shuAttributeKeys[rawKey];
  return Object.values(shuAttributeKeys).includes(rawKey) ? rawKey : null;
}

/** 统计全部规则组覆盖的不重复御魂套装数量。@param groups 规则组列表。@returns 覆盖套装数。 */
export function countRulePresetSets(groups: readonly SoulRuleGroup[]): number {
  const sets = new Set<string>();
  for (const group of groups) {
    if (group.setNames.length === 0) return ALL_SOUL_SET_NAMES.size;
    for (const name of group.setNames) sets.add(name);
  }
  return sets.size;
}

/**
 * 解析平安志 `yys-rule-preset` 格式对象为崽记 v2 `SoulRulePreset` 与导入提示（支持 529 条完整无截断导入）。
 * @param raw 已解析 JSON 根对象。
 * @returns 转换后的方案及告警列表。
 */
export function convertPingAnZhiPreset(raw: Record<string, unknown>): {
  preset: SoulRulePreset;
  warnings: string[];
} {
  if (!Array.isArray(raw.rules) || raw.rules.length === 0)
    throw new Error('平安志方案缺少有效的 rules 列表。');
  const warnings: string[] = [];
  const groups: SoulRuleGroup[] = [];
  let overflowCount = 0;

  for (let i = 0; i < raw.rules.length; i++) {
    const item = raw.rules[i];
    if (typeof item !== 'object' || item === null || Array.isArray(item)) continue;
    if (groups.length >= MAX_SOUL_RULE_GROUPS) {
      overflowCount += 1;
      continue;
    }
    const rule = item as Record<string, unknown>;
    const selector =
      typeof rule.selector === 'object' && rule.selector !== null
        ? (rule.selector as Record<string, unknown>)
        : {};
    const scoring =
      typeof rule.scoring === 'object' && rule.scoring !== null
        ? (rule.scoring as Record<string, unknown>)
        : {};
    const setIds = Array.isArray(selector.setIds)
      ? selector.setIds.filter(
          (s): s is string => typeof s === 'string' && ALL_SOUL_SET_NAMES.has(s),
        )
      : [];
    const pairsRaw = Array.isArray(selector.slotMainPairs) ? selector.slotMainPairs : [];
    const slotMainPairs: SlotMainPair[] = [];
    for (const pair of pairsRaw) {
      if (typeof pair !== 'object' || pair === null) continue;
      const p = pair as Record<string, unknown>;
      const main = mapPingAnZhiAttr(p.mainAttribute ?? p.main);
      if (
        typeof p.slot === 'number' &&
        Number.isInteger(p.slot) &&
        p.slot >= 1 &&
        p.slot <= 6 &&
        main
      )
        slotMainPairs.push({ slot: p.slot, main });
    }
    const coreSet = new Set<string>();
    for (const attr of Array.isArray(scoring.coreAttributes) ? scoring.coreAttributes : []) {
      const mapped = mapPingAnZhiAttr(attr);
      if (mapped) coreSet.add(mapped);
    }
    const coreSubstats = [...coreSet];
    const generalSet = new Set<string>();
    for (const attr of Array.isArray(scoring.generalAttributes) ? scoring.generalAttributes : []) {
      const mapped = mapPingAnZhiAttr(attr);
      if (mapped && !coreSet.has(mapped)) generalSet.add(mapped);
    }
    const generalSubstats = [...generalSet];
    const reqObj =
      typeof selector.requiredSubstats === 'object' && selector.requiredSubstats !== null
        ? (selector.requiredSubstats as Record<string, unknown>)
        : {};
    const requiredAllSubstats = [
      ...new Set(
        (Array.isArray(reqObj.allOf) ? reqObj.allOf : [])
          .map(mapPingAnZhiAttr)
          .filter((k): k is string => k !== null),
      ),
    ];
    const forbiddenSubstats = [
      ...new Set(
        (Array.isArray(selector.forbiddenSubstats) ? selector.forbiddenSubstats : [])
          .map(mapPingAnZhiAttr)
          .filter((k): k is string => k !== null),
      ),
    ];

    if (coreSubstats.length === 0 && generalSubstats.length === 0) continue;
    const totalKeys = coreSubstats.length + generalSubstats.length;
    const candidateUses = Array.isArray(rule.candidateUses) ? rule.candidateUses : [];
    const extremeSingleAttr =
      totalKeys === 1 ||
      candidateUses.some((u) => typeof u === 'string' && u.includes('.extreme.'));

    groups.push({
      id: typeof rule.id === 'string' && rule.id.trim() ? rule.id.trim() : `paz-${i + 1}`,
      name:
        typeof rule.name === 'string' && rule.name.trim() ? rule.name.trim() : `导入规则 ${i + 1}`,
      enabled: true,
      description:
        typeof rule.rawLabel === 'string'
          ? (rule.rawLabel.match(/用途说明：([^。]+)/)?.[1] ?? rule.rawLabel).slice(0, 48)
          : '',
      setNames: setIds,
      slotMainPairs,
      innateStats: [],
      coreSubstats: coreSubstats.length ? coreSubstats : generalSubstats.slice(0, 2),
      generalSubstats: coreSubstats.length ? generalSubstats : generalSubstats.slice(2),
      requiredAllSubstats,
      forbiddenSubstats,
      minEffectiveScore: totalKeys === 1 ? 5 : 6,
      minEffectiveUpgrades: extremeSingleAttr ? 4 : 3,
      extremeSingleAttr,
      ruleTier: extremeSingleAttr ? 'L3' : 'L2',
    });
  }

  if (groups.length === 0) throw new Error('平安志方案中没有可导入的有效规则。');
  if (overflowCount > 0)
    warnings.push(
      `原方案包含 ${groups.length + overflowCount} 条规则，已截断前 ${MAX_SOUL_RULE_GROUPS} 条。`,
    );
  const name =
    (typeof raw.name === 'string' && raw.name.trim()) ||
    (typeof raw.title === 'string' && raw.title.trim()) ||
    (typeof raw.author === 'string' && raw.author.trim()
      ? `${raw.author.trim().slice(0, 30)}（导入）`
      : '平安志导入方案');
  return {
    warnings,
    preset: {
      id: `imported-${Date.now()}`,
      name: name.slice(0, 80),
      description:
        typeof raw.rawDescription === 'string'
          ? raw.rawDescription.slice(0, 200)
          : '由平安志 yys-rule-preset JSON 转换导入。',
      builtin: false,
      updatedAt: new Date().toISOString(),
      upgradePolicy: { ...DEFAULT_UPGRADE_POLICY },
      extremeProtection: {
        minSpeed: 15.5,
        true17Speed: true,
        protectHeadTail: true,
        minSingleAttrUpgrades: 4,
      },
      groups: groups.slice(0, MAX_SOUL_RULE_GROUPS),
    },
  };
}
