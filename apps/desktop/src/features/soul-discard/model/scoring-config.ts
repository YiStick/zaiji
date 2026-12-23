/** @file 提供满级评分配置默认值和严格校验；损坏配置不回退成可弃置的默认结论。 */
import { shuUseRules } from './shu-rules';
import { scorePurposes } from './score-purposes';
import type { SoulScoringConfig, ShuRuleOverride, ShuUseRule } from './shu-types';

/** 只在没有保存过配置时使用默认值，不自动覆盖损坏内容。 */
export function defaultSoulScoringConfig(): SoulScoringConfig {
  return {
    version: 1,
    name: '姝酱满级参考 · 崽记保守配置',
    singleKeep: 4,
    pairKeep: 5,
    multiKeep: 6,
    suggestWasted: true,
    suggestReplaced: true,
    overrides: {},
  };
}

/** 校验普通对象。@param value 外部资料。@returns 可读取字典或空。 */
function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 限制分数在该类用途可达范围内。@param value 输入。@param max 上限。@returns 是否合法整数。 */
function score(value: unknown, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= max;
}

/** 有效次数仅计八类比例或功能属性，不把固定攻击、生命、防御误当百分比收益。 */
const effectiveKeys = new Set(scorePurposes.flatMap((purpose) => purpose.keys));

/** 配置边界。@param value 反序列化内容。@returns 严格校验后的独立对象。 */
export function parseSoulScoringConfig(value: unknown): SoulScoringConfig {
  if (
    !object(value) ||
    value.version !== 1 ||
    typeof value.name !== 'string' ||
    !value.name.trim() ||
    value.name.length > 80 ||
    !score(value.singleKeep, 6) ||
    !score(value.pairKeep, 7) ||
    !score(value.multiKeep, 9) ||
    typeof value.suggestWasted !== 'boolean' ||
    typeof value.suggestReplaced !== 'boolean' ||
    !object(value.overrides)
  )
    throw new Error('评分配置格式无效，请检查后重试。');
  /** overrides 只接收已知规则与有效属性，禁止原型字段或无效编号注入。 */
  const overrides: Record<string, ShuRuleOverride> = {};
  for (const [id, entry] of Object.entries(value.overrides)) {
    if (
      !shuUseRules.some((rule) => rule.id === id) ||
      !object(entry) ||
      typeof entry.enabled !== 'boolean' ||
      typeof entry.requireAll !== 'boolean' ||
      !Array.isArray(entry.keys) ||
      entry.keys.length < 1 ||
      entry.keys.length > 8 ||
      !entry.keys.every((key: unknown) => typeof key === 'string' && effectiveKeys.has(key)) ||
      new Set(entry.keys).size !== entry.keys.length ||
      !(entry.keepFrom === null || score(entry.keepFrom, 5 + Math.min(4, entry.keys.length)))
    )
      throw new Error('某条用途的属性或保留分数无效，请检查后重试。');
    overrides[id] = {
      enabled: entry.enabled,
      keys: entry.keys as string[],
      requireAll: entry.requireAll,
      keepFrom: entry.keepFrom as number | null,
    };
  }
  return {
    version: 1,
    name: value.name.trim(),
    singleKeep: value.singleKeep,
    pairKeep: value.pairKeep,
    multiKeep: value.multiKeep,
    suggestWasted: value.suggestWasted,
    suggestReplaced: value.suggestReplaced,
    overrides,
  };
}

/** 得到这条用途的生效保留线。@param rule 作者规则。@param config 当前配置。@returns 独立用途分数线。 */
export function shuKeepFrom(rule: ShuUseRule, config: SoulScoringConfig): number {
  /** override 与 count 使用用户生效属性，不能仍按修改前的单属性或多属性计分。 */
  const override = config.overrides[rule.id];
  const count = (override?.keys ?? rule.keys).length;
  return Math.min(
    5 + Math.min(4, count),
    override?.keepFrom ??
      (count === 1 ? config.singleKeep : count === 2 ? config.pairKeep : config.multiKeep),
  );
}
