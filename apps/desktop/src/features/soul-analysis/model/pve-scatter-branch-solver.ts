/** @file 散件与防御三两件套（无四件套绑定）的带剪枝分支定界求解器，精确覆盖满暴、配速与乘积目标。 */
import { setBonus } from '../../soul-calculator/hero-panels';
import type { BranchSolveOutcome } from './pve-branch-solver';
import { basePrimaryValue, buildSuffixBounds } from './pve-branch-helpers';
import type { IndexedSoul, PveSoulIndex } from './pve-bucket';
import { filterSlotCandidates } from './pve-bucket';
import { constraintEpsilon } from './pve-hero-stats';
import type { SearchCandidate, TaskProjection } from './pve-prune';
import { paretoPruneCandidates, projectSetEffect, toSearchCandidate } from './pve-prune';
import type { PveMainAttrKey } from './pve-types';

/** 无四件套绑定的分支定界求解请求。 */
export interface ScatterBranchSolveRequest {
  readonly index: PveSoulIndex;
  readonly projection: TaskProjection;
  readonly requireFullCrit: boolean;
  readonly minSpeed: number | null;
  readonly strictMinSpeed?: boolean;
  readonly mainAttrs?: Readonly<Partial<Record<number, readonly PveMainAttrKey[]>>>;
  readonly validInnateOnly: boolean;
  readonly maxBranches: number;
}

interface TaggedCandidate {
  readonly cand: SearchCandidate;
  readonly relSuitIdx: number;
}

/** 求解散件与防御三两件套在暴击、速度或乘积约束下的最优六件配装（自动计入两件套与同套六件加成）。 */
export function solveScatterBranchAndBoundPve(
  request: ScatterBranchSolveRequest,
): BranchSolveOutcome {
  const { index, projection, requireFullCrit, minSpeed, validInnateOnly, maxBranches } = request;
  const relSuitIdToIdx = new Map<string, number>();
  const relSuits: Array<{ primary: number; critDamage: number; crit: number }> = [];
  let maxUnitP = 0;
  let maxUnitCd = 0;
  let maxUnitCrit = 0;

  for (const key of projection.relevantBonusKeys) {
    for (const suitId of index.suitsByBonusKey.get(key) ?? []) {
      if (relSuitIdToIdx.has(suitId)) continue;
      const eff = setBonus(suitId);
      if (!eff) continue;
      const delta = projectSetEffect(eff.key, eff.value, projection);
      if (delta.primary <= 0 && delta.critDamage <= 0 && delta.crit <= 0) continue;
      relSuitIdToIdx.set(suitId, relSuits.length);
      relSuits.push({ primary: delta.primary, critDamage: delta.critDamage, crit: delta.crit });
      if (delta.primary > maxUnitP) maxUnitP = delta.primary;
      if (delta.critDamage > maxUnitCd) maxUnitCd = delta.critDamage;
      if (delta.crit > maxUnitCrit) maxUnitCrit = delta.crit;
    }
  }

  const slotLayers: TaggedCandidate[][] = [];
  for (let pos = 1; pos <= 6; pos++) {
    const filtered = filterSlotCandidates(
      index.byPosition[pos],
      request.mainAttrs?.[pos],
      validInnateOnly,
      projection.metric,
      requireFullCrit,
    );
    if (filtered.length === 0) return { items: [], visited: 0, truncated: false };
    const nonRel: SearchCandidate[] = [];
    const byRel = new Map<number, SearchCandidate[]>();
    for (const item of filtered) {
      const cand = toSearchCandidate(item, projection);
      const rIdx = relSuitIdToIdx.get(item.suitId);
      if (rIdx === undefined) nonRel.push(cand);
      else {
        const list = byRel.get(rIdx);
        if (list) list.push(cand);
        else byRel.set(rIdx, [cand]);
      }
    }
    const combined: TaggedCandidate[] = paretoPruneCandidates(nonRel, projection).map((cand) => ({
      cand,
      relSuitIdx: -1,
    }));
    for (const [rIdx, list] of byRel.entries()) {
      for (const cand of paretoPruneCandidates(list, projection)) {
        combined.push({ cand, relSuitIdx: rIdx });
      }
    }
    combined.sort(
      (a, b) =>
        b.cand.primary - a.cand.primary ||
        b.cand.critDamage - a.cand.critDamage ||
        b.cand.crit - a.cand.crit ||
        b.cand.speed - a.cand.speed,
    );
    slotLayers.push(combined);
  }

  slotLayers.sort((a, b) => a.length - b.length);
  const bounds = buildSuffixBounds(slotLayers.map((layer) => layer.map((entry) => entry.cand)));
  const suitCounts = new Uint8Array(relSuits.length);
  const chosen: IndexedSoul[] = new Array(6);
  const strictSpeed = Boolean(request.strictMinSpeed);
  let bestValue = Number.NEGATIVE_INFINITY;
  let bestItems: IndexedSoul[] = [];
  let visited = 0;
  let truncated = false;

  function dfs(
    depth: number,
    curP: number,
    curCd: number,
    curCrit: number,
    curSpd: number,
    twosCount: number,
    onesCount: number,
  ): void {
    if (truncated) return;
    if (minSpeed !== null && minSpeed > 0) {
      const maxSpd = curSpd + bounds.maxSpeed[depth];
      const eps = constraintEpsilon(maxSpd, minSpeed);
      if (strictSpeed ? maxSpd <= minSpeed + eps : maxSpd + eps < minSpeed) return;
    }
    if (depth === 6) {
      let setP = 0;
      let setCd = 0;
      let setCrit = 0;
      for (let s = 0; s < relSuits.length; s++) {
        const c = suitCounts[s];
        if (c >= 2) {
          const mult = c === 6 ? 2 : 1;
          setP += relSuits[s].primary * mult;
          setCd += relSuits[s].critDamage * mult;
          setCrit += relSuits[s].crit * mult;
        }
      }
      const totalCrit = curCrit + setCrit;
      if (requireFullCrit && totalCrit + constraintEpsilon(totalCrit, 1) < 1) return;
      const val = projection.isProduct ? (curP + setP) * (curCd + setCd) : curP + setP;
      if (val > bestValue) {
        bestValue = val;
        bestItems = chosen.slice();
      }
      return;
    }

    const rem = 6 - depth;
    const compOnes = Math.min(onesCount, rem);
    const canSix = twosCount <= 1 && onesCount === 0 && (twosCount === 0 ? rem === 6 : true);
    const maxUnits = Math.min(
      3,
      Math.max(canSix ? 2 : 0, twosCount + compOnes + Math.floor((rem - compOnes) / 2)),
    );
    if (requireFullCrit) {
      const maxCrit = curCrit + bounds.maxCrit[depth] + maxUnits * maxUnitCrit;
      if (maxCrit + constraintEpsilon(maxCrit, 1) < 1) return;
    }
    const upperP = curP + bounds.maxPrimary[depth] + maxUnits * maxUnitP;
    const upperVal = projection.isProduct
      ? upperP * (curCd + bounds.maxCd[depth] + maxUnits * maxUnitCd)
      : upperP;
    if (upperVal <= bestValue) return;

    const list = slotLayers[depth];
    for (let i = 0; i < list.length; i++) {
      if (++visited > maxBranches) {
        truncated = true;
        return;
      }
      const { cand, relSuitIdx } = list[i];
      chosen[depth] = cand.items[0];
      let nextTwos = twosCount;
      let nextOnes = onesCount;
      if (relSuitIdx >= 0) {
        const prev = suitCounts[relSuitIdx]++;
        if (prev === 0) nextOnes++;
        else if (prev === 1) (nextOnes--, nextTwos++);
      }
      dfs(
        depth + 1,
        curP + cand.primary,
        curCd + cand.critDamage,
        curCrit + cand.crit,
        curSpd + cand.speed,
        nextTwos,
        nextOnes,
      );
      if (relSuitIdx >= 0) suitCounts[relSuitIdx]--;
      if (truncated) return;
    }
  }

  dfs(
    0,
    basePrimaryValue(projection),
    projection.isProduct ? projection.base.critDamage : 0,
    projection.base.crit,
    projection.base.speed,
    0,
    0,
  );
  return { items: bestItems, visited, truncated };
}
