/** @file 0~14 级胚子 2/4/6 主属性与首领固有属性推导、校验及中文展示文案格式化模块。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import { soulInnateAttrs } from '../../souls/bonuses';
import { formatSoulAttrs } from '../../souls/souls';
import type {
  AllowedMainAttrsBySlot,
  EmbryoAttrConstraints,
  UpgradeDiagnoseInput,
  UpgradeTargetMode,
} from './upgrade-advisor-types';

/** 常用主属性与首领固有属性字段键常量。 */
const ATK = 'attackAdditionRate';
const DEF = 'defenseAdditionRate';
const HP = 'maxHpAdditionRate';
const CRIT = 'critRateAdditionVal';
const CDMG = 'critPowerAdditionVal';
const SPD = 'speedAdditionVal';
const HIT = 'debuffEnhance';
const RES = 'debuffResist';

/** 单种配装模式对应的 2/4/6 号位主属性与首领有效固有属性声明。 */
interface ModeRuleSpec {
  readonly slot2?: string;
  readonly slot4?: string;
  readonly slot6?: readonly string[];
  readonly innate?: readonly string[];
  readonly fixedSpd2?: boolean;
}

/** 各类配装方向的标准主属性与首领固有属性表。 */
const MODE_RULES: Readonly<Record<UpgradeTargetMode, ModeRuleSpec>> = {
  atk_crit: { slot2: ATK, slot4: ATK, slot6: [CRIT, CDMG], innate: [ATK, CRIT] },
  spd_atk_crit: { slot2: ATK, slot4: ATK, slot6: [CRIT, CDMG], innate: [ATK, CRIT] },
  pure_atk: { slot2: ATK, slot4: ATK, slot6: [ATK], innate: [ATK] },
  def_crit: { slot2: DEF, slot4: DEF, slot6: [CRIT, CDMG], innate: [DEF, CRIT] },
  def: { slot2: DEF, slot4: DEF, slot6: [DEF], innate: [DEF] },
  hp_crit: { slot2: HP, slot4: HP, slot6: [CRIT, CDMG], innate: [HP, CRIT] },
  hp: { slot2: HP, slot4: HP, slot6: [HP], innate: [HP] },
  pure_cdmg: { slot6: [CDMG] },
  hit: { slot4: HIT, innate: [HIT], fixedSpd2: true },
  resist: { slot4: RES, innate: [RES], fixedSpd2: true },
  speed: { fixedSpd2: true },
};

/**
 * 格式化主属性中文展示文案（如 `暴击伤害 +14%`）。
 * @param baseAttrs 御魂主属性字典。
 * @returns 中文主属性文本，缺失时返回 `未知主属性`。
 */
export function formatMainAttrLabel(baseAttrs: Record<string, unknown> | null | undefined): string {
  if (!baseAttrs || typeof baseAttrs !== 'object' || Object.keys(baseAttrs).length === 0) {
    return '未知主属性';
  }
  return formatSoulAttrs(baseAttrs, 2);
}

/**
 * 格式化首领固有属性中文展示文案（如 `攻击加成 +8%`），普通御魂返回 null。
 * @param innate 固有属性对象或原始首领固有字典。
 * @returns 中文固有属性文本或 null。
 */
export function formatInnateAttrLabel(
  innate: { readonly key: string; readonly value: number } | Record<string, number> | false | null,
): string | null {
  if (!innate) return null;
  if ('key' in innate && typeof innate.key === 'string' && typeof innate.value === 'number') {
    return formatSoulAttrs({ [innate.key]: innate.value }, 2);
  }
  return Object.keys(innate).length > 0 ? formatSoulAttrs(innate, 2) : null;
}

/** 按目标模式与速度需求构建主属性与首领固有约束。@param mode 模式。@param hasSpd 是否兼顾速度。@returns 校验约束。 */
function constraintsForMode(mode: UpgradeTargetMode, hasSpd: boolean): EmbryoAttrConstraints {
  const rule = MODE_RULES[mode];
  const slots: AllowedMainAttrsBySlot = {};
  if (rule.slot2) {
    const allowSpd = mode === 'spd_atk_crit' || (mode !== 'atk_crit' && hasSpd);
    slots[2] = allowSpd ? [rule.slot2, SPD] : [rule.slot2];
  } else if (rule.fixedSpd2 && (mode === 'speed' || hasSpd)) {
    slots[2] = [SPD];
  }
  if (rule.slot4) slots[4] = [rule.slot4];
  if (rule.slot6) slots[6] = rule.slot6;
  return { allowedMainAttrsBySlot: slots, allowedInnateAttrs: rule.innate };
}

/**
 * 根据 `focusKeys` 与可选 `mode` 自动推导 2/4/6 号位默认允许主属性及首领有效固有属性。
 * @param focusKeys 核心关注副属性键列表。
 * @param mode 可选显式目标模式。
 * @returns 推导后的主属性与首领固有约束。
 */
export function deriveEmbryoAttrConstraints(
  focusKeys: readonly string[],
  mode?: UpgradeTargetMode,
): EmbryoAttrConstraints {
  const keys = new Set(focusKeys);
  const hasSpd = keys.has(SPD);
  if (mode) return constraintsForMode(mode, hasSpd);
  const hasCrit = keys.has(CRIT);
  const hasCdmg = keys.has(CDMG);
  const hasAnyCrit = hasCrit || hasCdmg;
  if (keys.has(ATK)) {
    let resolved: UpgradeTargetMode = 'pure_atk';
    if (hasAnyCrit) resolved = hasSpd ? 'spd_atk_crit' : 'atk_crit';
    return constraintsForMode(resolved, hasSpd);
  }
  if (keys.has(DEF)) return constraintsForMode(hasAnyCrit ? 'def_crit' : 'def', hasSpd);
  if (keys.has(HP)) return constraintsForMode(hasAnyCrit ? 'hp_crit' : 'hp', hasSpd);
  if (hasCdmg && !hasCrit) return constraintsForMode('pure_cdmg', hasSpd);
  if (hasCrit && hasCdmg) return constraintsForMode(hasSpd ? 'spd_atk_crit' : 'atk_crit', hasSpd);
  if (keys.has(HIT)) return constraintsForMode('hit', hasSpd);
  if (keys.has(RES)) return constraintsForMode('resist', hasSpd);
  if (hasSpd && hasCrit) {
    return {
      allowedMainAttrsBySlot: { 2: [SPD], 6: [CRIT, CDMG] },
      allowedInnateAttrs: [CRIT, ATK],
    };
  }
  if (hasSpd) return constraintsForMode('speed', true);
  if (hasCrit) return { allowedMainAttrsBySlot: { 6: [CRIT, CDMG] }, allowedInnateAttrs: [CRIT] };
  return { allowedMainAttrsBySlot: {} };
}

/**
 * 合并显式覆盖与默认推导，生成单套诊断实际生效的主属性与首领固有约束。
 * @param input 诊断入参。
 * @returns 最终生效的主属性与固有属性约束。
 */
export function resolveUpgradeConstraints(input: UpgradeDiagnoseInput): EmbryoAttrConstraints {
  const base = deriveEmbryoAttrConstraints(input.focusKeys, input.mode);
  const slots: AllowedMainAttrsBySlot = { ...base.allowedMainAttrsBySlot };
  for (const pos of [2, 4, 6] as const) {
    if (input.allowedMainAttrsBySlot && Object.hasOwn(input.allowedMainAttrsBySlot, pos)) {
      slots[pos] = input.allowedMainAttrsBySlot[pos];
    } else if (input.preferredMainAttrs && Object.hasOwn(input.preferredMainAttrs, pos)) {
      slots[pos] = input.preferredMainAttrs[pos];
    }
  }
  const allowedInnateAttrs =
    input.allowedInnateAttrs !== undefined ? input.allowedInnateAttrs : base.allowedInnateAttrs;
  return { allowedMainAttrsBySlot: slots, allowedInnateAttrs };
}

/**
 * 校验单颗胚子的 2/4/6 号位主属性与首领固有属性是否对口；1/3/5 号位默认不限主属性。
 * @param position 号位（1~6）。
 * @param mainAttr 主属性键名。
 * @param isBoss 是否为首领御魂。
 * @param innateKey 首领固有属性键名（普通御魂为 null）。
 * @param constraints 生效约束。
 * @param extraMainBySlot 旧版显式号位约束（兼容 1/3/5 自定义场景）。
 * @returns 是否通过校验。
 */
export function matchesEmbryoAttrConstraints(
  position: number,
  mainAttr: string | null,
  isBoss: boolean,
  innateKey: string | null,
  constraints: EmbryoAttrConstraints,
  extraMainBySlot?: Readonly<Record<number, readonly string[]>>,
): boolean {
  const isFlexibleSlot = position === 2 || position === 4 || position === 6;
  const allowedMains = isFlexibleSlot
    ? constraints.allowedMainAttrsBySlot[position]
    : extraMainBySlot?.[position];
  if (allowedMains && allowedMains.length > 0 && (!mainAttr || !allowedMains.includes(mainAttr))) {
    return false;
  }
  const allowedInnates = constraints.allowedInnateAttrs;
  if (isBoss && allowedInnates && allowedInnates.length > 0) {
    return Boolean(innateKey && allowedInnates.includes(innateKey));
  }
  return true;
}

/**
 * 读取御魂首领固有属性并一次性完成主属性/固有校验与展示文案提取（供雷达胚子扫描复用）。
 * @param soul 原始御魂记录。
 * @param position 号位。
 * @param mainAttr 主属性键名。
 * @param isBoss 是否为首领御魂。
 * @param constraints 生效约束。
 * @returns 通过时返回主/固有展示文案，否则返回 null。
 */
export function checkRadarEmbryoAttrs(
  soul: SoulRecord,
  position: number,
  mainAttr: string | null,
  isBoss: boolean,
  constraints: EmbryoAttrConstraints,
): { mainAttrLabel: string; innateAttrLabel: string | null } | null {
  const innateRaw = soulInnateAttrs(soul);
  const innateKey = innateRaw ? (Object.keys(innateRaw)[0] ?? null) : null;
  if (!matchesEmbryoAttrConstraints(position, mainAttr, isBoss, innateKey, constraints)) {
    return null;
  }
  return {
    mainAttrLabel: formatMainAttrLabel(soul.baseAttrs),
    innateAttrLabel: formatInnateAttrLabel(innateRaw),
  };
}
