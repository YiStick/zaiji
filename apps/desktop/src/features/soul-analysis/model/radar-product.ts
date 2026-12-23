/** @file 御魂雷达乘积类复合维度求解器：2D/3D Pareto 剪枝与满暴/超星分支界定搜索。 */
import type { ParsedRadarSoul, TwoPieceBonus } from './radar-metrics';
import { RADAR_REF_BASE } from './radar-config';
import { twoPieceBonusOf } from './radar-metrics';
import { OFF_PAIRS } from './radar-linear';

/** 乘积求值模式。 */
type ProductMode = 'atk_cdmg' | 'def_cdmg' | 'hp_cdmg' | 'spd_atk_crit';

/** 跨套装复用同一份全局槽位的乘积 Pareto 剪枝结果，随 globalSlots 自动回收。 */
const globalPruneCache = new WeakMap<
  readonly ParsedRadarSoul[][],
  Map<ProductMode, ParsedRadarSoul[][]>
>();

/** 提取乘积模式下单件的主输出增量。@param item 御魂。@param mode 模式。@returns 主输出增量。 */
function primaryOf(item: ParsedRadarSoul, mode: ProductMode): number {
  if (mode === 'def_cdmg') return item.defenseRate * RADAR_REF_BASE.defense + item.defense;
  if (mode === 'hp_cdmg') return item.hpRate * RADAR_REF_BASE.hp + item.hp;
  return item.attackRate * RADAR_REF_BASE.attack + item.attack;
}

/** 轻量 Pareto 剪枝：保留同槽位在(主输出, 暴击, 暴伤, 速度)上的非支配前沿。 */
function pruneForProduct(
  list: readonly ParsedRadarSoul[],
  mode: ProductMode,
  limit: number,
): ParsedRadarSoul[] {
  const scored = list.map((item) => ({
    item,
    p: primaryOf(item, mode),
    c: item.crit,
    d: item.critDamage,
    s: mode === 'spd_atk_crit' ? item.speed : 0,
  }));
  scored.sort(
    (x, y) => y.p + y.c * 4000 + y.d * 3500 + y.s * 30 - (x.p + x.c * 4000 + x.d * 3500 + x.s * 30),
  );
  const frontier: typeof scored = [];
  for (const cand of scored) {
    let dominated = false;
    for (const kept of frontier) {
      if (kept.p >= cand.p && kept.c >= cand.c && kept.d >= cand.d && kept.s >= cand.s) {
        dominated = true;
        break;
      }
    }
    if (!dominated) {
      frontier.push(cand);
      if (frontier.length >= limit) break;
    }
  }
  return frontier.map((entry) => entry.item);
}

/** 获取或构建全局槽位在指定乘积模式下的已剪枝候选。 */
function getPrunedGlobalSlots(
  globalSlots: readonly ParsedRadarSoul[][],
  mode: ProductMode,
): ParsedRadarSoul[][] {
  let byMode = globalPruneCache.get(globalSlots);
  if (!byMode) {
    byMode = new Map();
    globalPruneCache.set(globalSlots, byMode);
  }
  let cached = byMode.get(mode);
  if (!cached) {
    cached = globalSlots.map((list) => pruneForProduct(list, mode, 6));
    byMode.set(mode, cached);
  }
  return cached;
}

/** 单遍汇总六件御魂的暴击、暴伤与目标百分比两件套加成，避免叶子节点 3 次重建 Map。 */
function computeProductSetBonuses(
  chosen: readonly ParsedRadarSoul[],
  rateKey: TwoPieceBonus['key'],
  counts: Map<string, number>,
): { crit: number; critDamage: number; rate: number } {
  counts.clear();
  for (let i = 0; i < 6; i++) {
    const name = chosen[i].suitName;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  let crit = 0;
  let critDamage = 0;
  let rate = 0;
  for (const [name, count] of counts) {
    if (count < 2) continue;
    const bonus = twoPieceBonusOf(name);
    if (!bonus) continue;
    const mult = count >= 6 ? 2 : 1;
    if (bonus.key === 'crit') crit += bonus.value * mult;
    else if (bonus.key === 'critDamage') critDamage += bonus.value * mult;
    else if (bonus.key === rateKey) rate += bonus.value * mult;
  }
  return { crit, critDamage, rate };
}

/** 求解单套装满暴乘积面板（攻×爆伤 / 防×爆伤 / 生×爆伤 / 超星速攻暴）。 */
export function solveProductForSuit(
  suitName: string,
  suitSlots: readonly ParsedRadarSoul[][],
  globalSlots: readonly ParsedRadarSoul[][],
  mode: ProductMode,
): { value: number; pieces: ParsedRadarSoul[] } | null {
  const sCands = suitSlots.map((list) => pruneForProduct(list, mode, 6));
  const gCands = getPrunedGlobalSlots(globalSlots, mode);
  const suitTwo = twoPieceBonusOf(suitName);
  const needSpeed = mode === 'spd_atk_crit' ? 128 - RADAR_REF_BASE.speed : 0;
  const maxSetCrit = suitTwo?.key === 'crit' ? 0.3 : 0.15;
  let rateKey: TwoPieceBonus['key'] = 'attackRate';
  let baseVal: number = RADAR_REF_BASE.attack;
  if (mode === 'def_cdmg') {
    rateKey = 'defenseRate';
    baseVal = RADAR_REF_BASE.defense;
  } else if (mode === 'hp_cdmg') {
    rateKey = 'hpRate';
    baseVal = RADAR_REF_BASE.hp;
  }
  let bestVal = -1;
  let bestPieces: ParsedRadarSoul[] | null = null;
  const chosen: ParsedRadarSoul[] = new Array(6);
  const leafCounts = new Map<string, number>();

  for (const [a, b] of OFF_PAIRS) {
    const pools = [0, 1, 2, 3, 4, 5].map((idx) =>
      idx === a || idx === b ? gCands[idx] : sCands[idx],
    );
    if (pools.some((pool) => pool.length === 0)) continue;
    const maxCritRem = new Array<number>(7).fill(0);
    const maxSpdRem = new Array<number>(7).fill(0);
    for (let idx = 5; idx >= 0; idx--) {
      let mc = 0;
      let ms = 0;
      for (const item of pools[idx]) {
        if (item.crit > mc) mc = item.crit;
        if (item.speed > ms) ms = item.speed;
      }
      maxCritRem[idx] = maxCritRem[idx + 1] + mc;
      maxSpdRem[idx] = maxSpdRem[idx + 1] + ms;
    }
    const dfs = (slot: number, critAcc: number, spdAcc: number) => {
      if (RADAR_REF_BASE.crit + critAcc + maxCritRem[slot] + maxSetCrit < 1 - 1e-6) return;
      if (needSpeed > 0 && spdAcc + maxSpdRem[slot] < needSpeed - 1e-6) return;
      if (slot === 6) {
        const setBonus = computeProductSetBonuses(chosen, rateKey, leafCounts);
        if (RADAR_REF_BASE.crit + critAcc + setBonus.crit < 1 - 1e-6) return;
        let cd = RADAR_REF_BASE.critDamage + setBonus.critDamage;
        let prim = 0;
        let rate = setBonus.rate;
        for (let i = 0; i < 6; i++) {
          const item = chosen[i];
          cd += item.critDamage;
          if (mode === 'def_cdmg') {
            prim += item.defense;
            rate += item.defenseRate;
          } else if (mode === 'hp_cdmg') {
            prim += item.hp;
            rate += item.hpRate;
          } else {
            prim += item.attack;
            rate += item.attackRate;
          }
        }
        const val = (baseVal * (1 + rate) + prim) * cd;
        if (val > bestVal) {
          bestVal = val;
          bestPieces = [...chosen];
        }
        return;
      }
      for (const item of pools[slot]) {
        chosen[slot] = item;
        dfs(slot + 1, critAcc + item.crit, spdAcc + item.speed);
      }
    };
    dfs(0, 0, 0);
  }
  return bestPieces ? { value: bestVal, pieces: bestPieces } : null;
}
