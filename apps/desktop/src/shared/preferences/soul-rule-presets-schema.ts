/** @file 校验御魂规则方案持久化与导出结构（同时支持 v2 紧凑增量/全量与 v1 旧版迁移，规则上限 600 条）。 */

/** 单套方案允许的最大规则组数量（完整覆盖平安志 529 条与 78 套全量展开）。 */
export const MAX_SOUL_RULE_GROUPS = 600;

const VALID_LEG_MODES = new Set(['never', 'full-only', 'normal']);
const VALID_BUILTIN_BASES = new Set(['high-strict', 'medium-balanced', 'low-novice']);
const VALID_RULE_TIERS = new Set(['L1', 'L2', 'L3']);
const VALID_ARCHETYPES = new Set(Array.from({ length: 14 }, (_, idx) => `A${idx + 1}`));
const VALID_SOUL_ATTR_KEYS = new Set(
  'attackAdditionVal,attackAdditionRate,defenseAdditionVal,defenseAdditionRate,maxHpAdditionVal,maxHpAdditionRate,speedAdditionVal,critRateAdditionVal,critPowerAdditionVal,debuffEnhance,debuffResist,攻击,攻击加成,防御,防御加成,生命,生命加成,速度,暴击,暴击伤害,效果命中,效果抵抗'.split(
    ',',
  ),
);
const LEGACY_V1_SLOT_MAIN_RE = /^[1-6]:[^:\s]{1,16}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function isIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}
function isNumInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}
function isStringArray(value: unknown, maxLen: number, maxItemLen = 64): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= maxLen &&
    value.every(
      (item) => typeof item === 'string' && item.trim().length > 0 && item.length <= maxItemLen,
    )
  );
}
function isAttrKeyArray(value: unknown, maxLen = 16): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= maxLen &&
    value.every((item) => typeof item === 'string' && VALID_SOUL_ATTR_KEYS.has(item))
  );
}
function isSlotMainPairArray(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.length <= 36 &&
    value.every(
      (item) =>
        (typeof item === 'string' && LEGACY_V1_SLOT_MAIN_RE.test(item)) ||
        (isRecord(item) &&
          isIntInRange(item.slot, 1, 6) &&
          typeof item.main === 'string' &&
          VALID_SOUL_ATTR_KEYS.has(item.main)),
    )
  );
}

/** 校验单条可视化规则组结构。@param group 未知规则组。@returns 无返回值，失败抛出错误。 */
export function validateRuleGroup(group: unknown): void {
  if (
    !isRecord(group) ||
    typeof group.id !== 'string' ||
    !group.id.trim() ||
    group.id.length > 80 ||
    typeof group.name !== 'string' ||
    !group.name.trim() ||
    group.name.length > 80 ||
    typeof group.enabled !== 'boolean' ||
    typeof group.description !== 'string' ||
    group.description.length > 240 ||
    !isStringArray(group.setNames, 100, 64) ||
    !isSlotMainPairArray(group.slotMainPairs) ||
    !isAttrKeyArray(group.innateStats) ||
    !isAttrKeyArray(group.coreSubstats) ||
    !isAttrKeyArray(group.generalSubstats) ||
    !isAttrKeyArray(group.requiredAllSubstats) ||
    !isAttrKeyArray(group.forbiddenSubstats) ||
    !isIntInRange(group.minEffectiveScore, 0, 9) ||
    !isIntInRange(group.minEffectiveUpgrades, 0, 5) ||
    typeof group.extremeSingleAttr !== 'boolean'
  )
    throw new Error('御魂规则组结构或参数无效。');
  if (
    group.archetype !== undefined &&
    (typeof group.archetype !== 'string' || !VALID_ARCHETYPES.has(group.archetype))
  )
    throw new Error('御魂规则组流派代码无效。');
  if (
    group.ruleTier !== undefined &&
    (typeof group.ruleTier !== 'string' || !VALID_RULE_TIERS.has(group.ruleTier))
  )
    throw new Error('御魂规则组层级标识无效。');
  if (group.heroes !== undefined && !isStringArray(group.heroes, 30))
    throw new Error('御魂规则组代表式神列表无效。');
}

function validateExtremeProtection(value: unknown): void {
  if (
    !isRecord(value) ||
    !isNumInRange(value.minSpeed, 8, 25) ||
    typeof value.true17Speed !== 'boolean' ||
    typeof value.protectHeadTail !== 'boolean' ||
    !isIntInRange(value.minSingleAttrUpgrades, 2, 5)
  )
    throw new Error('极速与单属性保护参数无效。');
}

function validateUpgradePolicy(value: unknown): void {
  if (
    !isRecord(value) ||
    typeof value.allow2Legs !== 'string' ||
    !VALID_LEG_MODES.has(value.allow2Legs) ||
    typeof value.allow3Legs !== 'string' ||
    !VALID_LEG_MODES.has(value.allow3Legs) ||
    !isIntInRange(value.minKeepUpgrades, 0, 5) ||
    !isIntInRange(value.excellentUpgrades, 1, 5) ||
    value.excellentUpgrades < value.minKeepUpgrades ||
    !isIntInRange(value.redundancyCount, 1, 20) ||
    typeof value.includeAssist !== 'boolean'
  )
    throw new Error('御魂强化命中与同款冗余参数无效。');
}

function validateLegacyV1Policy(preset: Record<string, unknown>): void {
  if (
    !isRecord(preset.tiers) ||
    !isIntInRange(preset.tiers.discardBelow, 1, 9) ||
    !isIntInRange(preset.tiers.observeBelow, 1, 9) ||
    !isIntInRange(preset.tiers.keepFrom, 1, 9) ||
    !isIntInRange(preset.tiers.excellentFrom, 1, 9) ||
    !isRecord(preset.crippledPolicy) ||
    typeof preset.crippledPolicy.legs2RequireFullCore !== 'boolean' ||
    !isIntInRange(preset.crippledPolicy.legs3MaxWasted, 0, 4) ||
    !isIntInRange(preset.crippledPolicy.legs4MinEffectiveUpgrades, 0, 5)
  )
    throw new Error('旧版御魂规则方案策略参数无效。');
}

function validateGroupList(value: unknown, errorMsg: string): void {
  if (!Array.isArray(value) || value.length > MAX_SOUL_RULE_GROUPS) throw new Error(errorMsg);
  for (const group of value) validateRuleGroup(group);
}

/** 校验单套御魂规则方案（支持 v2 全量/紧凑增量及 v1 旧版导入）。@param preset 未知方案对象。@returns 无返回值。 */
export function validateSingleSoulRulePreset(preset: unknown): void {
  if (
    !isRecord(preset) ||
    typeof preset.id !== 'string' ||
    !preset.id.trim() ||
    typeof preset.name !== 'string' ||
    !preset.name.trim() ||
    preset.name.length > 80 ||
    typeof preset.description !== 'string' ||
    typeof preset.builtin !== 'boolean' ||
    typeof preset.updatedAt !== 'string'
  )
    throw new Error('御魂规则方案基础字段无效。');
  validateExtremeProtection(preset.extremeProtection);
  if (preset.upgradePolicy !== undefined) validateUpgradePolicy(preset.upgradePolicy);
  else validateLegacyV1Policy(preset);
  if (
    preset.baseBuiltinId !== undefined &&
    (typeof preset.baseBuiltinId !== 'string' || !VALID_BUILTIN_BASES.has(preset.baseBuiltinId))
  )
    throw new Error('关联内置模板编号无效。');
  if (
    preset.disabledGroupIds !== undefined &&
    !isStringArray(preset.disabledGroupIds, MAX_SOUL_RULE_GROUPS)
  )
    throw new Error('停用规则编号列表无效。');
  if (
    preset.deletedGroupIds !== undefined &&
    !isStringArray(preset.deletedGroupIds, MAX_SOUL_RULE_GROUPS)
  )
    throw new Error('删除规则编号列表无效。');
  if (preset.overrideGroups !== undefined)
    validateGroupList(preset.overrideGroups, '覆写规则组数量超出上限。');
  if (preset.groups !== undefined)
    validateGroupList(preset.groups, `御魂规则组数量不能超过 ${MAX_SOUL_RULE_GROUPS} 条。`);
  else if (!preset.baseBuiltinId) throw new Error('非模板方案必须包含完整规则组列表。');
}

/** 校验 `zaiji-soul-rule-presets-v1` 持久化仓库（同时兼容 v1 旧格式与 v2 紧凑格式）。@param parsed 已解析 JSON。@returns 无返回值。 */
export function validateSoulRulePresetsPayload(parsed: unknown): void {
  if (
    !isRecord(parsed) ||
    (parsed.version !== 1 && parsed.version !== 2) ||
    typeof parsed.activeId !== 'string' ||
    !parsed.activeId.trim() ||
    !Array.isArray(parsed.presets) ||
    parsed.presets.length < 1 ||
    parsed.presets.length > 30
  )
    throw new Error('御魂规则方案库格式或版本无效。');
  const seen = new Set<string>();
  for (const preset of parsed.presets) {
    validateSingleSoulRulePreset(preset);
    const id = (preset as Record<string, unknown>).id as string;
    if (seen.has(id)) throw new Error('御魂规则方案编号存在重复。');
    seen.add(id);
  }
  if (!seen.has(parsed.activeId)) throw new Error('当前启用的御魂规则方案不存在。');
}
