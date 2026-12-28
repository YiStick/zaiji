/** @file 实现御魂规则方案的双格式 JSON 导出与导入（兼容崽记 v2/v1 `zaiji-soul-rule-preset` 与平安志 `yys-rule-preset`）。 */
import { normalizeSoulRuleGroup } from '../../../shared/preferences/soul-rule-group-normalizer';
import { validateSingleSoulRulePreset } from '../../../shared/preferences/soul-rule-presets-schema';
import { DEFAULT_UPGRADE_POLICY, isBuiltinPresetId } from './rule-preset-builtins';
import { hydrateCompactPreset } from './rule-preset-compact';
import { convertPingAnZhiPreset, countRulePresetSets } from './rule-preset-pinganzhi';
import type { CompactSoulRulePreset, SoulRulePreset, SoulUpgradePolicy } from './rule-preset-types';

/** 崽记标准导出 JSON 外壳结构（v2）。 */
export interface ZaijiRulePresetExport {
  readonly format: 'zaiji-soul-rule-preset';
  readonly version: 2;
  readonly exportedAt: string;
  readonly preset: SoulRulePreset;
}

/** 导入预校验结果与摘要，供确认弹框展示后再提交落盘。 */
export interface RulePresetImportPreview {
  readonly sourceFormat: 'zaiji-soul-rule-preset' | 'yys-rule-preset';
  readonly preset: SoulRulePreset;
  readonly summary: {
    readonly name: string;
    readonly groupCount: number;
    readonly setCount: number;
    readonly warnings: readonly string[];
  };
}

/** 从旧版 v1 方案对象提取等价 v2 `SoulUpgradePolicy`。@param raw 旧方案记录。@returns 升级后判定策略。 */
export function migrateLegacyPresetPolicy(raw: Record<string, unknown>): SoulUpgradePolicy {
  const crippled =
    typeof raw.crippledPolicy === 'object' && raw.crippledPolicy !== null
      ? (raw.crippledPolicy as Record<string, unknown>)
      : null;
  const maxWasted3 = typeof crippled?.legs3MaxWasted === 'number' ? crippled.legs3MaxWasted : 1;
  const fullCore2 = crippled?.legs2RequireFullCore !== false;
  return {
    allow2Legs: fullCore2 ? 'never' : 'full-only',
    allow3Legs: maxWasted3 === 0 ? 'never' : maxWasted3 >= 2 ? 'normal' : 'full-only',
    minKeepUpgrades: 3,
    excellentUpgrades: 4,
    redundancyCount: maxWasted3 >= 2 ? 5 : 3,
    includeAssist: false,
  };
}

/** 导出单套方案为带格式标识的格式化 JSON 字符串。@param preset 待导出方案。@returns JSON 文本。 */
export function exportRulePresetJson(preset: SoulRulePreset): string {
  const payload: ZaijiRulePresetExport = {
    format: 'zaiji-soul-rule-preset',
    version: 2,
    exportedAt: new Date().toISOString(),
    preset,
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

/**
 * 严格解析用户粘贴或上传的规则 JSON（兼容崽记 v2/v1 与平安志 `yys-rule-preset`，上限 600 条规则）。
 * @param rawText 原始 JSON 文本。
 * @returns 含来源格式、校验后方案与摘要的预览结果；格式错误时抛出可读中文错误。
 */
export function parseImportedRulePreset(rawText: string): RulePresetImportPreview {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('JSON 语法无效，请检查是否粘贴完整。');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
    throw new Error('规则 JSON 顶层必须为对象。');
  const record = parsed as Record<string, unknown>;
  if (record.format === 'yys-rule-preset') {
    const { preset, warnings } = convertPingAnZhiPreset(record);
    validateSingleSoulRulePreset(preset);
    return {
      sourceFormat: 'yys-rule-preset',
      preset,
      summary: {
        name: preset.name,
        groupCount: preset.groups.length,
        setCount: countRulePresetSets(preset.groups),
        warnings,
      },
    };
  }
  if (
    record.format === 'zaiji-soul-rule-preset' &&
    (record.version === 1 || record.version === 2)
  ) {
    validateSingleSoulRulePreset(record.preset);
    const rawPreset = structuredClone(record.preset as Record<string, unknown>);
    const upgradePolicy =
      rawPreset.upgradePolicy && typeof rawPreset.upgradePolicy === 'object'
        ? (rawPreset.upgradePolicy as SoulUpgradePolicy)
        : record.version === 1
          ? migrateLegacyPresetPolicy(rawPreset)
          : { ...DEFAULT_UPGRADE_POLICY };
    const baseId =
      typeof rawPreset.baseBuiltinId === 'string' && isBuiltinPresetId(rawPreset.baseBuiltinId)
        ? rawPreset.baseBuiltinId
        : undefined;
    const now = new Date().toISOString();
    const id = `imported-${Date.now()}`;
    const name = String(rawPreset.name);
    const description = String(rawPreset.description ?? '');
    const extremeProtection = rawPreset.extremeProtection as SoulRulePreset['extremeProtection'];
    const preset: SoulRulePreset = Array.isArray(rawPreset.groups)
      ? {
          id,
          name,
          description,
          builtin: false,
          ...(baseId ? { baseBuiltinId: baseId } : {}),
          updatedAt: now,
          upgradePolicy,
          extremeProtection,
          groups: (rawPreset.groups as SoulRulePreset['groups']).map((group) =>
            normalizeSoulRuleGroup(group),
          ),
        }
      : hydrateCompactPreset({
          ...(rawPreset as unknown as CompactSoulRulePreset),
          id,
          name,
          description,
          builtin: false,
          baseBuiltinId: baseId,
          updatedAt: now,
          upgradePolicy,
          extremeProtection,
        });
    validateSingleSoulRulePreset(preset);
    return {
      sourceFormat: 'zaiji-soul-rule-preset',
      preset,
      summary: {
        name: preset.name,
        groupCount: preset.groups.length,
        setCount: countRulePresetSets(preset.groups),
        warnings: record.version === 1 ? ['已自动将旧版 v1 方案升级至 v2 强化命中次数模型。'] : [],
      },
    };
  }
  throw new Error('不支持的方案格式，请导入崽记或平安志导出的 JSON 规则文件。');
}
