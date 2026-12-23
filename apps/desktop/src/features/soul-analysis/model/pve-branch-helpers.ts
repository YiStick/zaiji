/** @file 分支定界求解辅助：后缀上界构造、基础主值提取、跨格剪枝缓存与散件两件超级槽生成。 */
import { setBonus } from '../../soul-calculator/hero-panels';
import type { IndexedSoul, PveSoulIndex } from './pve-bucket';
import { filterSlotCandidates } from './pve-bucket';
import type { SearchCandidate, TaskProjection } from './pve-prune';
import { combinePairCandidate, paretoPruneCandidates, toSearchCandidate } from './pve-prune';
import type { PveMainAttrKey } from './pve-types';

/** 同口径批量求解（如 52–91 格输出矩阵或 8 项速度输出）共用的无损 Pareto 剪枝缓存。 */
export interface PvePruneCache {
  /** 按 suitId 缓存已剪枝的 1..6 号位候选桶。 */
  readonly bySuit: Map<string, SearchCandidate[][]>;
  /** 全库按位置剪枝的候选桶（仅在存在「任意两件」列时按需构建）。 */
  anyPos: SearchCandidate[][] | null;
  /** 按 `p1 * 10 + p2` 缓存的 15 组散件两件超级槽。 */
  readonly scatterPairLayers: Map<number, SearchCandidate[]>;
}

/** 创建空的跨格 Pareto 剪枝缓存。@returns 供同口径批次复用的缓存对象。 */
export function createPvePruneCache(): PvePruneCache {
  return { bySuit: new Map(), anyPos: null, scatterPairLayers: new Map() };
}

/** 分支定界单次任务参数。 */
export interface BranchSolveRequest {
  /** 预构建全库索引。 */
  index: PveSoulIndex;
  /** 必须凑齐四件的套装编号与可选指定两件套编号。 */
  fourSuitId: string;
  twoSuitId: string | null;
  /** 任务维度投影配置。 */
  projection: TaskProjection;
  /** 是否强制满暴与可选最低速度及严格大于标记。 */
  requireFullCrit: boolean;
  minSpeed: number | null;
  strictMinSpeed?: boolean;
  /** 按位置限制的主属性键与有效固有首领过滤。 */
  mainAttrs?: Readonly<Partial<Record<number, readonly PveMainAttrKey[]>>>;
  validInnateOnly: boolean;
  /** 最大分支访问预算。 */
  maxBranches: number;
  /** 可选同口径跨格剪枝缓存，用于复用同套装与散件两件超级槽的 Pareto 前沿。 */
  pruneCache?: PvePruneCache;
}

/** 单组槽位分配下的后缀最大值数组，支持 O(1) 可行性与上界剪枝。 */
interface SuffixBounds {
  maxPrimary: Float64Array;
  maxCd: Float64Array;
  maxCrit: Float64Array;
  maxSpeed: Float64Array;
}

/** 计算基础面板中的主维度初始值（用于乘积上界计算）。@param projection 任务投影。@returns 基础主维度数值。 */
export function basePrimaryValue(projection: TaskProjection): number {
  const { metric, base } = projection;
  if (metric === 'attackCritDamage' || metric === 'attack') return base.attack;
  if (metric === 'defenseCritDamage' || metric === 'defense') return base.defense;
  if (metric === 'hpCritDamage' || metric === 'hp') return base.hp;
  if (metric === 'critDamage') return base.critDamage;
  if (metric === 'speed') return base.speed;
  if (metric === 'effectHit') return base.effectHit;
  return base.effectResist;
}

/** 为各层候选列表构建后缀最大值表。@param layers 每层已剪枝候选数组。@returns 后缀上界数组。 */
export function buildSuffixBounds(layers: readonly (readonly SearchCandidate[])[]): SuffixBounds {
  const n = layers.length;
  const maxPrimary = new Float64Array(n + 1);
  const maxCd = new Float64Array(n + 1);
  const maxCrit = new Float64Array(n + 1);
  const maxSpeed = new Float64Array(n + 1);
  for (let i = n - 1; i >= 0; i--) {
    let mp = Number.NEGATIVE_INFINITY;
    let mcd = Number.NEGATIVE_INFINITY;
    let mcr = Number.NEGATIVE_INFINITY;
    let msp = Number.NEGATIVE_INFINITY;
    for (const c of layers[i]) {
      if (c.primary > mp) mp = c.primary;
      if (c.critDamage > mcd) mcd = c.critDamage;
      if (c.crit > mcr) mcr = c.crit;
      if (c.speed > msp) msp = c.speed;
    }
    maxPrimary[i] = maxPrimary[i + 1] + mp;
    maxCd[i] = maxCd[i + 1] + mcd;
    maxCrit[i] = maxCrit[i + 1] + mcr;
    maxSpeed[i] = maxSpeed[i + 1] + msp;
  }
  return { maxPrimary, maxCd, maxCrit, maxSpeed };
}

/** 对一组 1..6 号位原始桶批量执行前置过滤与无损 Pareto 剪枝。 */
export function prunePositionBuckets(
  rawSlots: readonly IndexedSoul[][],
  request: BranchSolveRequest,
): SearchCandidate[][] {
  const result: SearchCandidate[][] = [[], [], [], [], [], [], []];
  for (let pos = 1; pos <= 6; pos++) {
    const filtered = filterSlotCandidates(
      rawSlots[pos],
      request.mainAttrs?.[pos],
      request.validInnateOnly,
      request.projection.metric,
      request.requireFullCrit,
    );
    result[pos] = paretoPruneCandidates(
      filtered.map((item) => toSearchCandidate(item, request.projection)),
      request.projection,
    );
  }
  return result;
}

/** 优先从缓存获取指定套装的已剪枝位置桶，未命中时剪枝并写回缓存。 */
export function getPrunedSuitBuckets(
  suitId: string,
  request: BranchSolveRequest,
  cache: Map<string, SearchCandidate[][]>,
): SearchCandidate[][] | null {
  const hit = cache.get(suitId);
  if (hit) return hit;
  const raw = request.index.bySuitAndPos.get(suitId);
  if (!raw) return null;
  const pruned = prunePositionBuckets(raw, request);
  cache.set(suitId, pruned);
  return pruned;
}

/**
 * 为「四件套 + 任意两件」在指定位置对 (p1, p2) 上构造无损 Pareto 超级两件槽。
 * 跳过已在相关套装循环中覆盖的同套重复配对，并支持跨格缓存复用。
 */
export function buildScatterPairLayer(
  request: BranchSolveRequest,
  p1: number,
  p2: number,
  anyPosPruned: readonly (readonly SearchCandidate[])[],
  suitPrunedCache: Map<string, SearchCandidate[][]>,
): SearchCandidate[] {
  const pairKey = p1 * 10 + p2;
  const cached = request.pruneCache?.scatterPairLayers.get(pairKey);
  if (cached) return cached;

  const { index, projection } = request;
  const relevantSuits = new Set<string>();
  for (const key of projection.relevantBonusKeys) {
    for (const suitId of index.suitsByBonusKey.get(key) ?? []) relevantSuits.add(suitId);
  }

  const pairs: SearchCandidate[] = [];
  const list1 = anyPosPruned[p1];
  const list2 = anyPosPruned[p2];

  for (let i = 0; i < list1.length; i++) {
    const a = list1[i];
    const suitA = a.items[0].suitId;
    for (let j = 0; j < list2.length; j++) {
      const b = list2[j];
      const sameSuit = suitA === b.items[0].suitId;
      /** 同属相关增益套装的组合会在下方按完整单套前沿枚举，此处跳过重复构造。 */
      if (sameSuit && relevantSuits.has(suitA)) continue;
      const bonusKey = sameSuit ? a.items[0].setBonusKey : null;
      const bonusVal = sameSuit ? a.items[0].setBonusValue : 0;
      pairs.push(combinePairCandidate(a, b, bonusKey, bonusVal, projection));
    }
  }

  for (const suitId of relevantSuits) {
    const slots = getPrunedSuitBuckets(suitId, request, suitPrunedCache);
    if (!slots) continue;
    const c1 = slots[p1];
    const c2 = slots[p2];
    if (c1.length === 0 || c2.length === 0) continue;
    const eff = setBonus(suitId);
    const key = eff ? eff.key : null;
    const val = eff ? eff.value : 0;
    for (let i = 0; i < c1.length; i++) {
      const a = c1[i];
      for (let j = 0; j < c2.length; j++) {
        pairs.push(combinePairCandidate(a, c2[j], key, val, projection));
      }
    }
  }
  const pruned = paretoPruneCandidates(pairs, projection);
  request.pruneCache?.scatterPairLayers.set(pairKey, pruned);
  return pruned;
}
