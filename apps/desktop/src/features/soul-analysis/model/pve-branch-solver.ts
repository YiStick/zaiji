/** @file 实现带后缀上界、乘积线性松弛与截断保护的分支定界 PVE 求解器。 */
import { setBonus } from '../../soul-calculator/hero-panels';
import type { BranchSolveRequest } from './pve-branch-helpers';
import {
  basePrimaryValue,
  buildScatterPairLayer,
  buildSuffixBounds,
  getPrunedSuitBuckets,
  prunePositionBuckets,
} from './pve-branch-helpers';
import type { IndexedSoul } from './pve-bucket';
import { constraintEpsilon } from './pve-hero-stats';
import { sixSlotPairs } from './pve-linear-solver';
import type { SearchCandidate } from './pve-prune';
import { projectSetEffect } from './pve-prune';

export type { BranchSolveRequest } from './pve-branch-helpers';

/** 分支定界求解返回结果。 */
export interface BranchSolveOutcome {
  /** 命中的 6 颗索引御魂，无解时为空。 */
  items: IndexedSoul[];
  /** 累计访问分支数。 */
  visited: number;
  /** 是否因命中分支预算上限而截断。 */
  truncated: boolean;
}

/**
 * 执行带剪枝的分支定界搜索，求解固定 4+2 或 4+任意 2 的乘积/约束最优解。
 * @param request 求解请求参数。
 * @returns 最优 6 颗御魂、访问分支数与是否截断标记。
 */
export function solveBranchAndBoundPve(request: BranchSolveRequest): BranchSolveOutcome {
  const { index, fourSuitId, twoSuitId, projection, requireFullCrit, minSpeed, pruneCache } =
    request;
  const suitPrunedCache = pruneCache?.bySuit ?? new Map<string, SearchCandidate[][]>();
  const fourPruned = getPrunedSuitBuckets(fourSuitId, request, suitPrunedCache);
  if (!fourPruned) return { items: [], visited: 0, truncated: false };

  let twoPruned: SearchCandidate[][] = [[], [], [], [], [], [], []];
  let anyPosPruned: SearchCandidate[][] = [[], [], [], [], [], [], []];

  if (twoSuitId !== null) {
    const hitTwo = getPrunedSuitBuckets(twoSuitId, request, suitPrunedCache);
    if (!hitTwo) return { items: [], visited: 0, truncated: false };
    twoPruned = hitTwo;
  } else if (pruneCache) {
    if (!pruneCache.anyPos) pruneCache.anyPos = prunePositionBuckets(index.byPosition, request);
    anyPosPruned = pruneCache.anyPos;
  } else {
    anyPosPruned = prunePositionBuckets(index.byPosition, request);
  }

  const fourEff = setBonus(fourSuitId);
  const fourDelta = projectSetEffect(fourEff?.key ?? null, fourEff?.value ?? 0, projection);
  const twoEff = twoSuitId !== null ? setBonus(twoSuitId) : null;
  const twoDelta = projectSetEffect(twoEff?.key ?? null, twoEff?.value ?? 0, projection);

  const initPrimary = basePrimaryValue(projection) + fourDelta.primary + twoDelta.primary;
  const initCd =
    (projection.isProduct ? projection.base.critDamage : 0) +
    fourDelta.critDamage +
    twoDelta.critDamage;
  const initCrit = projection.base.crit + fourDelta.crit + twoDelta.crit;
  const initSpeed = projection.base.speed + fourDelta.speed + twoDelta.speed;
  const strictSpeed = Boolean(request.strictMinSpeed);

  let bestValue = Number.NEGATIVE_INFINITY;
  let bestItems: IndexedSoul[] = [];
  let visited = 0;
  let truncated = false;

  for (const [p1, p2] of sixSlotPairs) {
    if (truncated) break;
    const layers: SearchCandidate[][] = [];
    let validLayout = true;
    for (let pos = 1; pos <= 6; pos++) {
      if (pos === p1 || pos === p2) continue;
      if (fourPruned[pos].length === 0) {
        validLayout = false;
        break;
      }
      layers.push(fourPruned[pos]);
    }
    if (!validLayout) continue;

    if (twoSuitId !== null) {
      if (twoPruned[p1].length === 0 || twoPruned[p2].length === 0) continue;
      layers.push(twoPruned[p1], twoPruned[p2]);
    } else {
      const pairLayer = buildScatterPairLayer(request, p1, p2, anyPosPruned, suitPrunedCache);
      if (pairLayer.length === 0) continue;
      layers.push(pairLayer);
    }

    layers.sort((a, b) => a.length - b.length);
    const bounds = buildSuffixBounds(layers);
    const depthLimit = layers.length;
    const chosen: SearchCandidate[] = new Array(depthLimit);

    /** 递归分支定界核心过程。 */
    function dfs(
      depth: number,
      curP: number,
      curCd: number,
      curCrit: number,
      curSpd: number,
    ): void {
      if (truncated) return;
      if (requireFullCrit) {
        const maxCrit = curCrit + bounds.maxCrit[depth];
        if (maxCrit + constraintEpsilon(maxCrit, 1) < 1) return;
      }
      if (minSpeed !== null && minSpeed > 0) {
        const maxSpd = curSpd + bounds.maxSpeed[depth];
        const eps = constraintEpsilon(maxSpd, minSpeed);
        if (strictSpeed ? maxSpd <= minSpeed + eps : maxSpd + eps < minSpeed) return;
      }
      const upperP = curP + bounds.maxPrimary[depth];
      const upperVal = projection.isProduct ? upperP * (curCd + bounds.maxCd[depth]) : upperP;
      if (upperVal <= bestValue) return;

      if (depth === depthLimit) {
        const val = projection.isProduct ? curP * curCd : curP;
        if (val > bestValue) {
          bestValue = val;
          bestItems = chosen.flatMap((c) => c.items);
        }
        return;
      }

      const list = layers[depth];
      for (let i = 0; i < list.length; i++) {
        visited += 1;
        if (visited > request.maxBranches) {
          truncated = true;
          return;
        }
        const cand = list[i];
        chosen[depth] = cand;
        dfs(
          depth + 1,
          curP + cand.primary,
          curCd + cand.critDamage,
          curCrit + cand.crit,
          curSpd + cand.speed,
        );
        if (truncated) return;
      }
    }

    dfs(0, initPrimary, initCd, initCrit, initSpeed);
  }

  return { items: bestItems, visited, truncated };
}
