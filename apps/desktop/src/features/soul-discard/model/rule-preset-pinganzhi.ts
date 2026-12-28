/** @file 将平安志 `yys-rule-preset` JSON 规则无截断转换为崽记 v2 可视化规则方案（上限 600 条，未知套装安全跳过防全套通配）。 */
import {
  normalizeSingleSlotMainPair,
  normalizeSoulAttrKey,
} from '../../../shared/preferences/soul-rule-group-normalizer';
import { MAX_SOUL_RULE_GROUPS } from '../../../shared/preferences/soul-rule-presets-schema';
import { DEFAULT_UPGRADE_POLICY } from './rule-preset-builtins';
import {
  ALL_SOUL_SET_NAMES,
  type SlotMainPair,
  type SoulRuleGroup,
  type SoulRulePreset,
} from './rule-preset-types';

/** 归一化去重属性列表并按上限截断。@param list 原始数组。@param exclude 可选排除集合。@returns 规范键数组。 */
function mapAttrArray(list: unknown, exclude?: ReadonlySet<string>): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const mapped = normalizeSoulAttrKey(item);
    if (!mapped || seen.has(mapped) || exclude?.has(mapped)) continue;
    seen.add(mapped);
    out.push(mapped);
    if (out.length >= 16) break;
  }
  return out;
}

/**
 * 统计全部规则组覆盖的不重复御魂套装数量。
 * @param groups 规则组列表。
 * @returns 覆盖套装数。
 */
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
 * 若某条规则原本指定了非空 `selector.setIds` 但全部套装均不在当前 78 套目录中，则跳过该规则并输出告警，严禁退化为 `setNames: []` 全局通配。
 * @param raw 已解析 JSON 根对象。
 * @returns 转换后的方案及告警列表。
 */
export function convertPingAnZhiPreset(raw: Record<string, unknown>): {
  preset: SoulRulePreset;
  warnings: string[];
} {
  if (!Array.isArray(raw.rules) || raw.rules.length === 0) {
    throw new Error('平安志方案缺少有效的 rules 列表。');
  }
  const warnings: string[] = [];
  const groups: SoulRuleGroup[] = [];
  const unknownSuits = new Set<string>();
  let skippedUnknownSetRules = 0;
  let overflowCount = 0;

  for (let i = 0; i < raw.rules.length; i++) {
    const item = raw.rules[i];
    if (typeof item !== 'object' || item === null || Array.isArray(item)) continue;
    const rule = item as Record<string, unknown>;
    const selector =
      typeof rule.selector === 'object' && rule.selector !== null
        ? (rule.selector as Record<string, unknown>)
        : {};
    const scoring =
      typeof rule.scoring === 'object' && rule.scoring !== null
        ? (rule.scoring as Record<string, unknown>)
        : {};

    const hasExplicitSetScope = Array.isArray(selector.setIds) && selector.setIds.length > 0;
    const matchedSets: string[] = [];
    for (const entry of Array.isArray(selector.setIds) ? selector.setIds : []) {
      const trimmed = typeof entry === 'string' ? entry.trim() : '';
      if (!trimmed) continue;
      if (ALL_SOUL_SET_NAMES.has(trimmed)) matchedSets.push(trimmed);
      else unknownSuits.add(trimmed.slice(0, 32));
    }
    const setIds = [...new Set(matchedSets)].slice(0, 100);
    if (hasExplicitSetScope && setIds.length === 0) {
      skippedUnknownSetRules += 1;
      continue;
    }

    const slotMainPairs: SlotMainPair[] = [];
    const pairSeen = new Set<string>();
    for (const pair of Array.isArray(selector.slotMainPairs) ? selector.slotMainPairs : []) {
      if (typeof pair !== 'object' || pair === null) continue;
      const p = pair as Record<string, unknown>;
      const norm = normalizeSingleSlotMainPair({ slot: p.slot, main: p.mainAttribute ?? p.main });
      if (!norm) continue;
      const sig = `${norm.slot}:${norm.main}`;
      if (!pairSeen.has(sig) && slotMainPairs.length < 36) {
        pairSeen.add(sig);
        slotMainPairs.push(norm);
      }
    }

    const coreSubstats = mapAttrArray(scoring.coreAttributes);
    const generalSubstats = mapAttrArray(scoring.generalAttributes, new Set(coreSubstats));
    if (coreSubstats.length === 0 && generalSubstats.length === 0) continue;
    if (groups.length >= MAX_SOUL_RULE_GROUPS) {
      overflowCount += 1;
      continue;
    }

    const reqObj =
      typeof selector.requiredSubstats === 'object' && selector.requiredSubstats !== null
        ? (selector.requiredSubstats as Record<string, unknown>)
        : {};
    const requiredAllSubstats = mapAttrArray(reqObj.allOf);
    const forbiddenSubstats = mapAttrArray(selector.forbiddenSubstats);
    const totalKeys = coreSubstats.length + generalSubstats.length;
    const candidateUses = Array.isArray(rule.candidateUses) ? rule.candidateUses : [];
    const extremeSingleAttr =
      totalKeys === 1 ||
      candidateUses.some((u) => typeof u === 'string' && u.includes('.extreme.'));
    const rawId = typeof rule.id === 'string' && rule.id.trim() ? rule.id.trim() : `paz-${i + 1}`;
    const rawName =
      typeof rule.name === 'string' && rule.name.trim() ? rule.name.trim() : `导入规则 ${i + 1}`;

    groups.push({
      id: rawId.slice(0, 80),
      name: rawName.slice(0, 80),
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

  const unknownText = [...unknownSuits].slice(0, 5).join('、') || '未知套装';
  if (groups.length === 0) {
    throw new Error(
      skippedUnknownSetRules > 0
        ? `平安志方案中的规则仅针对未收录御魂套装（${unknownText}），已阻断退化为全套装通配。`
        : '平安志方案中没有可导入的有效规则。',
    );
  }
  if (skippedUnknownSetRules > 0) {
    warnings.push(
      `已跳过 ${skippedUnknownSetRules} 条仅针对未收录御魂套装（${unknownText}）的规则，避免误退化为全套装通配。`,
    );
  } else if (unknownSuits.size > 0) {
    warnings.push(`已忽略规则中未收录的御魂套装名称：${unknownText}。`);
  }
  if (overflowCount > 0) {
    warnings.push(
      `原方案包含 ${groups.length + overflowCount} 条规则，已截断前 ${MAX_SOUL_RULE_GROUPS} 条。`,
    );
  }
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
