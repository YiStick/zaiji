/** @file 把计算当时的条件转为可读摘要与签名，避免缓存结果使用新条件解释。 */
import soulCatalog from '../../../shared/catalog/data/soul-catalog.json';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { formatDisplayNumber } from '../../../shared/number-format';
import type { HeroSelection } from './hero-selection';
import { mainOptions, metrics, panelMetrics } from './config';
import type { CachedCalculation } from './result-cache';
import type { SearchOptions } from './search-types';
import type { PanelBonus } from './panel';
import { resolveKyokotsuOrbs } from './set-damage-bonus';

/** 额外加成摘要始终显示业务名称，不能把内部字段名暴露到界面。 */
const bonusNames: Record<keyof PanelBonus, string> = {
  attack: '攻击',
  hp: '生命',
  defense: '防御',
  speed: '速度',
  crit: '暴击',
  critDamage: '暴击伤害',
  effectHit: '效果命中',
  effectResist: '效果抵抗',
  attackRate: '攻击加成',
  hpRate: '生命加成',
  defenseRate: '防御加成',
};

/** 整理额外加成。@param bonus 加成数值。@returns 中文属性摘要。 */
function bonusSummary(bonus: PanelBonus): string {
  return (
    (Object.keys(bonusNames) as (keyof PanelBonus)[])
      .filter((key) => bonus[key] !== 0)
      .map((key) => {
        const percent =
          key.endsWith('Rate') || ['crit', 'critDamage', 'effectHit', 'effectResist'].includes(key);
        return `${bonusNames[key]} ${formatDisplayNumber(bonus[key] * (percent ? 100 : 1), 6)}${percent ? '%' : ''}`;
      })
      .join(' · ') || '无'
  );
}

/** 参与签名的表单与账号。 */
export interface CalculationInput {
  /** 当前快照及形态。 */
  data: AccountSnapshot | null;
  hero: HeroSelection;
  edited: boolean;
  /** 实际用于计算的参数。 */
  options: SearchOptions;
}

/** 生成稳定条件签名。@param input 当前参数。@returns 不含完整御魂库存的签名。 */
export function calculationSignature(input: CalculationInput): string {
  return JSON.stringify({
    account: [
      input.data?.server_id,
      input.data?.short_id,
      input.data?.name,
      input.data?.captured_at,
      input.data?.souls?.length,
    ],
    hero: input.hero,
    edited: input.edited,
    options: input.options,
  });
}

/** 格式化筛选范围摘要。@param options 搜索条件。@returns 范围描述。 */
function scopeSummary(options: SearchOptions): string {
  const parts = [
    options.unequippedOnly ? '仅未装备' : '全部装备状态',
    options.sixStarOnly ? '仅六星' : '全部星级',
    options.maxLevel ? '仅强化 +15' : '全部强化等级',
  ];
  if (options.excludeInPlan) parts.push('排除方案占用');
  if (options.excludedUids?.length) parts.push(`排除 ${options.excludedUids.length} 件指定御魂`);
  return `范围：${parts.join(' · ')}`;
}

/** 捕获条件摘要。@param input 本次输入。@returns 与结果一起保存的口径。 */
export function calculationContext(input: CalculationInput): Omit<CachedCalculation, 'outcome'> {
  const { data, hero, edited, options } = input;
  const number = (value: number) => formatDisplayNumber(value, 6);
  const awakeText =
    hero.awake === 'awake' ? '已觉醒' : hero.awake === 'none' ? '无觉醒形态' : '未觉醒';
  const damageModeNote =
    options.damageBonusMode === 'with-set-bonus'
      ? [
          `增伤口径：计入四件套与首领对怪增伤（狂骨按 ${resolveKyokotsuOrbs(options.damageBonusOptions)} 火）`,
        ]
      : [];
  const conditions = [
    `快照时间：${data?.captured_at ?? '未记录'}`,
    scopeSummary(options),
    ...damageModeNote,
    ...options.sets.map(
      (set) =>
        `套装：${(soulCatalog as Record<string, string>)[set.id] ?? set.id}至少 ${set.count} 件`,
    ),
    ...(options.setGroups ?? []).map((group) => `套装方向：${group.direction} ${group.count} 件套`),
    ...[2, 4, 6].map(
      (slot) =>
        `${slot} 号位：${(options.mainAttrs[slot] ?? []).map((key) => mainOptions[slot].find((item) => item.key === key)?.name ?? key).join(' / ') || '不限'}`,
    ),
    ...options.constraints.map((rule) => {
      const definition = metrics.find((item) => item.key === rule.metric);
      const unit = definition?.percent ? '%' : '';
      const factor = definition?.percent ? 100 : 1;
      return `限制：${rule.min == null ? '不限' : number(rule.min * factor) + unit} ≤ ${definition?.name} ≤ ${rule.max == null ? '不限' : number(rule.max * factor) + unit}`;
    }),
    `裸面板${edited ? '（手动调整）' : ''}：${panelMetrics.map((item) => `${item.name} ${number(options.base[item.key as keyof typeof options.base] * (item.percent ? 100 : 1))}${item.percent ? '%' : ''}`).join(' · ')}`,
    `额外加成：${bonusSummary(options.extra)}`,
  ];
  return {
    version: 1,
    computedAt: new Date().toISOString(),
    accountLabel: `${data?.name || '未命名角色'}${data?.short_id ? `（${data.short_id}）` : ''}`,
    heroLabel: `${hero.name || '手动面板'} · ${hero.star} 星 ${hero.level} 级 · ${awakeText}`,
    metric: options.metric,
    signature: calculationSignature(input),
    conditions,
  };
}
