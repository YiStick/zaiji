/** @file 已核实的四件套与首领两件套对怪增伤系数，供可选增伤口径计算与结果展示。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import type { DamageBonusOptions, Metric } from './search-types';

/** 单条已核实的套装对怪增伤口径。 */
export interface SetDamageBonusEntry {
  /** 套装编号、名称及触发件数。 */
  suitId: string;
  name: string;
  requiredCount: 2 | 4;
  /** 独立增伤倍率（例如 1.4 表示 +40%）。 */
  multiplier: number;
  /** 口径与触发前提的中文说明。 */
  description: string;
}

/** 一套御魂在增伤口径下的总倍率与明细。 */
export interface SetDamageBonusBreakdown {
  /** 全部生效独立乘区的连乘总倍率；无增伤套时为 1。 */
  totalMultiplier: number;
  /** 触发的增伤套装明细。 */
  entries: SetDamageBonusEntry[];
}

/** 固定乘区的常见四件套与首领两件套映射，数值按游戏满条件常规基准标注。 */
const fixedDamageBonuses: readonly SetDamageBonusEntry[] = [
  {
    suitId: '300030',
    name: '破势',
    requiredCount: 4,
    multiplier: 1.4,
    description: '目标生命高于 70% 增伤 40%',
  },
  {
    suitId: '300022',
    name: '心眼',
    requiredCount: 4,
    multiplier: 1.5,
    description: '目标生命低于 30% 增伤 50%',
  },
  {
    suitId: '300083',
    name: '海月火玉',
    requiredCount: 4,
    multiplier: 1.4,
    description: '额外消耗 1 鬼火增伤 40%',
  },
  {
    suitId: '300086',
    name: '隐念',
    requiredCount: 4,
    multiplier: 1.4,
    description: '同目标多段递增均值基准 40%',
  },
  {
    suitId: '300020',
    name: '鸣屋',
    requiredCount: 4,
    multiplier: 1.45,
    description: '目标受控状态增伤 45%',
  },
  {
    suitId: '300081',
    name: '恶楼',
    requiredCount: 4,
    multiplier: 1.8,
    description: '解封后增伤 80%',
  },
  {
    suitId: '300052',
    name: '荒骷髅',
    requiredCount: 2,
    multiplier: 1.1,
    description: '首领两件套对怪物增伤 10%',
  },
];

/** 狂骨套装编号，按鬼火数线性增加增伤倍率（每火 +8%）。 */
export const KYOKOTSU_SUIT_ID = '300048';

/**
 * 规范化狂骨鬼火数量（0 至 8 点，默认 8 火）。
 * @param options 增伤口径参数。
 * @returns 合法的狂骨鬼火数。
 */
export function resolveKyokotsuOrbs(options?: DamageBonusOptions): number {
  const raw = options?.kyokotsuOrbs;
  if (raw == null || !Number.isFinite(raw)) return 8;
  return Math.max(0, Math.min(8, raw));
}

/**
 * 构造当前增伤口径下的完整增伤规则表（含按鬼火数计算的狂骨）。
 * @param options 增伤口径参数。
 * @returns 四件套与首领两件套增伤条目。
 */
export function allDamageBonusEntries(options?: DamageBonusOptions): SetDamageBonusEntry[] {
  const orbs = resolveKyokotsuOrbs(options);
  const kyokotsu: SetDamageBonusEntry = {
    suitId: KYOKOTSU_SUIT_ID,
    name: '狂骨',
    requiredCount: 4,
    multiplier: 1 + 0.08 * orbs,
    description: `按 ${orbs} 点鬼火计算（每火 +8%，共 +${Math.round(orbs * 8)}%）`,
  };
  return [...fixedDamageBonuses, kyokotsu];
}

/**
 * 判断某目标指标是否受对怪增伤套装乘区影响。
 * @param metric 计算目标指标。
 * @returns 伤害类指标为真，治疗/护盾/基础属性为假。
 */
export function isDamageBonusMetric(metric: Metric): boolean {
  return (
    metric === 'damage' ||
    metric === 'hpDamage' ||
    metric === 'defenseDamage' ||
    metric === 'damageExpectation'
  );
}

/**
 * 计算完整六件御魂的对怪增伤倍率与触发明细。
 * @param pieces 六件御魂。
 * @param options 增伤口径参数。
 * @returns 总倍率与触发条目列表。
 */
export function computeSetDamageBonus(
  pieces: readonly SoulRecord[],
  options?: DamageBonusOptions,
): SetDamageBonusBreakdown {
  const counts = new Map<string, number>();
  for (const piece of pieces) {
    const id = String(piece.suitId);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const entries: SetDamageBonusEntry[] = [];
  let totalMultiplier = 1;
  for (const rule of allDamageBonusEntries(options)) {
    if ((counts.get(rule.suitId) ?? 0) >= rule.requiredCount) {
      entries.push(rule);
      totalMultiplier *= rule.multiplier;
    }
  }
  return { totalMultiplier, entries };
}

/**
 * 使用增量套装计数与预构建增伤规则表计算保守倍率上界（DFS 热路径零分配版本）。
 * @param chosenCounts 当前前缀各套装已选件数。
 * @param remainingCounts 剩余位置各增伤套装最大可用件数。
 * @param entries 预构建的增伤规则表。
 * @returns 绝对不小于任何合法补全方案实际倍率的保守上界。
 */
export function maxReachableDamageMultiplierFromCounts(
  chosenCounts: ReadonlyMap<string, number>,
  remainingCounts: ReadonlyMap<string, number>,
  entries: readonly SetDamageBonusEntry[],
): number {
  let maxFour = 1;
  let maxBoss = 1;
  for (const rule of entries) {
    const reachable =
      (chosenCounts.get(rule.suitId) ?? 0) + (remainingCounts.get(rule.suitId) ?? 0);
    if (reachable < rule.requiredCount) continue;
    if (rule.requiredCount === 4) {
      if (rule.multiplier > maxFour) maxFour = rule.multiplier;
    } else {
      maxBoss *= rule.multiplier;
    }
  }
  return maxFour * maxBoss;
}

/**
 * 计算从当前搜索前缀出发可达到的最高保守增伤倍率上界（供无损剪枝与测试调用）。
 * @param chosen 已选御魂前缀。
 * @param remainingCounts 每个增伤套装在剩余位置中仍可提供的最大件数。
 * @param options 增伤口径参数。
 * @returns 绝对不小于任何合法补全方案实际倍率的保守上界。
 */
export function maxReachableDamageMultiplier(
  chosen: readonly { soul: SoulRecord }[],
  remainingCounts: ReadonlyMap<string, number>,
  options?: DamageBonusOptions,
): number {
  const chosenCounts = new Map<string, number>();
  for (const item of chosen) {
    const id = String(item.soul.suitId);
    chosenCounts.set(id, (chosenCounts.get(id) ?? 0) + 1);
  }
  return maxReachableDamageMultiplierFromCounts(
    chosenCounts,
    remainingCounts,
    allDamageBonusEntries(options),
  );
}
