/** @file 由现有参考资料生成满级御魂用途的虚拟模块，发布时只携带实际参与判断的字段。 */
import type { Plugin } from 'vite';
import reference from '../references/community-soul-guides/2026-11-07/pinganzhi-effective.json' with { type: 'json' };
import { shuAttributeKeys } from '../src/features/soul-discard/model/shu-types.ts';
import type { ShuUseRule } from '../src/features/soul-discard/model/shu-types.ts';

/** virtualId 为应用入口，resolvedId 供构建器识别已解析模块。 */
const virtualId = 'virtual:shu-use-rules';
const resolvedId = `\0${virtualId}`;

/** 校对资料中的属性名。@param key 参考字段。@returns 崽记使用的属性键。 */
function attribute(key: string): string {
  /** mapped 是实际字段，未知属性在生成阶段明确报错。 */
  const mapped = shuAttributeKeys[key];
  if (!mapped) throw new Error(`姝酱有效属性资料包含未知字段：${key}`);
  return mapped;
}

/**
 * 提取一条有效用途所需的事实条件。
 * @param rule 已收录的参考条件，附加选择器需要先核对适用边界。
 * @returns 满级整理使用的套装、属性、组合要求与用途说明。
 */
function projectUseRule(rule: (typeof reference.rules)[number]): ShuUseRule {
  /** keys 为去重后的有效属性；selector 保留套装与号位主属性的配对关系。 */
  const keys = [
    ...new Set([...rule.scoring.coreAttributes, ...rule.scoring.generalAttributes]),
  ].map(attribute);
  const selector = rule.selector;
  /** unsupported 为空时才可按现有逻辑导入，避免以后静默丢失新增限制。 */
  const unsupported = [
    selector.all,
    selector.any,
    selector.forbiddenSubstats,
    selector.level,
    selector.mainAttributes,
    selector.scenarios,
    selector.setCommonness,
    selector.setGroupIds,
    selector.substatCounts,
  ];
  if (
    selector.setIds.length !== 1 ||
    !keys.length ||
    !selector.slotMainPairs.length ||
    rule.expression !== null ||
    selector.not !== null ||
    selector.requiredSubstats.atLeast !== null ||
    unsupported.some((values) => values.length > 0) ||
    selector.quality.length !== 1 ||
    selector.quality[0] !== 6 ||
    selector.slotMainPairs.some(
      (pair) => !Number.isInteger(pair.slot) || pair.slot < 1 || pair.slot > 6,
    )
  )
    throw new Error('姝酱有效属性规则结构变化，请先核对资料。');
  return {
    id: rule.id,
    name: rule.name,
    setName: selector.setIds[0],
    pairs: selector.slotMainPairs.map((pair) => ({
      slot: pair.slot,
      main: attribute(pair.mainAttribute),
    })),
    keys,
    all: selector.requiredSubstats.allOf.map(attribute),
    any: selector.requiredSubstats.anyOf.map(attribute),
    extreme: rule.candidateUses.some((use) => use.includes('.extreme.')),
  };
}

/** 输出逐条校验的用途条件。@returns 生产、开发与测试共用的 Vite 插件。 */
export function shuRulesPlugin(): Plugin {
  return {
    name: 'shu-use-rules',
    /** @param id 应用的模块引用。@returns 虚拟模块编号或空值。 */
    resolveId(id) {
      return id === virtualId ? resolvedId : null;
    },
    /** @param id Vite 已解析的模块。@returns 整理页需要的用途数据源码或空值。 */
    load(id) {
      if (id !== resolvedId) return null;
      /** rules 由配置依赖中的参考文件生成，修改资料后随 Vite 配置重新加载。 */
      const rules = reference.rules.map(projectUseRule);
      return `export const shuUseRules = ${JSON.stringify(rules)};`;
    },
  };
}
