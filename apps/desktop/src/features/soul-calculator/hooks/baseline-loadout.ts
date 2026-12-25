/** @file 从账号快照提取可供对比的已穿戴/预设六件基线方案，并调用正式引擎核算面板差值。 */
import type { AccountSnapshot, SoulRecord } from '../../../shared/types/account-types';
import { evaluationUid } from '../model/evaluation-identity';
import { compareLoadouts } from '../model/loadout-improvement';
import type { LoadoutImprovement } from '../model/loadout-improvement';
import type { SearchOptions } from '../model/search-types';

/** 一条可供结果页对比的基线配装。 */
export interface BaselineLoadoutOption {
  /** 唯一标识。 */
  id: string;
  /** 下拉展示名。 */
  label: string;
  /** 是否与当前选中式神绑定。 */
  matchesHero: boolean;
  /** 完整的六件御魂实例。 */
  pieces: SoulRecord[];
}

/** 按 UID 集合解析完整的六件御魂。@param uids 六件标识。@param map 御魂索引。@returns 完整六件或空。 */
function resolveSixPieces(
  uids: readonly (string | null)[] | null | undefined,
  map: ReadonlyMap<string, SoulRecord>,
): SoulRecord[] | null {
  if (!uids) return null;
  const pieces: SoulRecord[] = [];
  for (const raw of uids) {
    const uid = evaluationUid(raw);
    if (!uid) continue;
    const found = map.get(uid);
    if (found) pieces.push(found);
  }
  return pieces.length === 6 ? pieces : null;
}

/**
 * 提取当前账号快照中所有完整六件预设/方案作为对比基线，优先标记属于当前式神的方案。
 * @param snapshot 当前角色快照。
 * @param heroId 当前选中式神编号。
 * @returns 可供对比的基线列表（最多 24 条，绑定当前式神者置顶）。
 */
export function extractBaselineLoadouts(
  snapshot: AccountSnapshot | null | undefined,
  heroId: string | undefined,
): BaselineLoadoutOption[] {
  if (!snapshot?.souls?.length) return [];
  const soulMap = new Map<string, SoulRecord>();
  for (const soul of snapshot.souls) {
    const uid = evaluationUid(soul.uid);
    if (uid) soulMap.set(uid, soul);
  }
  const matchedHeroUids = new Set<string>();
  if (heroId) {
    for (const hero of snapshot.heroes ?? []) {
      if (String(hero.heroId) === heroId && hero.heroUid != null) {
        matchedHeroUids.add(String(hero.heroUid));
      }
    }
  }
  const results: BaselineLoadoutOption[] = [];
  const seenKey = new Set<string>();

  for (const team of snapshot.team_presets?.teams ?? []) {
    for (const [heroUid, loadout] of Object.entries(team.loadouts)) {
      if (loadout.source !== 'preset') continue;
      const pieces = resolveSixPieces(loadout.uids, soulMap);
      if (!pieces) continue;
      const key = pieces
        .map((piece) => String(piece.uid))
        .sort()
        .join(',');
      if (seenKey.has(key)) continue;
      seenKey.add(key);
      const matchesHero = matchedHeroUids.has(heroUid);
      results.push({
        id: `preset:${team.id}:${heroUid}`,
        label: `${matchesHero ? '★ ' : ''}预设「${team.name}」`,
        matchesHero,
        pieces,
      });
    }
  }

  for (const plan of snapshot.soul_plans ?? []) {
    const pieces = resolveSixPieces(plan.uids, soulMap);
    if (!pieces) continue;
    const key = pieces
      .map((piece) => String(piece.uid))
      .sort()
      .join(',');
    if (seenKey.has(key)) continue;
    seenKey.add(key);
    const matchesHero = (plan.bindings ?? []).some((bind) => matchedHeroUids.has(bind.heroUid));
    results.push({
      id: `plan:${plan.index}`,
      label: `${matchesHero ? '★ ' : ''}方案 #${plan.index}${plan.name ? ` · ${plan.name}` : ''}`,
      matchesHero,
      pieces,
    });
  }

  return results
    .sort((left, right) => Number(right.matchesHero) - Number(left.matchesHero))
    .slice(0, 24);
}

/**
 * 将当前推荐方案与选定基线方案做同口径差值核算。
 * @param baseline 基线六件御魂。
 * @param candidate 推荐六件御魂。
 * @param options 当前计算口径。
 * @param snapshotId 快照标识。
 * @returns 提升与差值报告。
 */
export function evaluateBaselineDiff(
  baseline: SoulRecord[],
  candidate: SoulRecord[],
  options: SearchOptions,
  snapshotId: string,
): LoadoutImprovement {
  return compareLoadouts(baseline, candidate, {
    id: 'single-compare',
    snapshotId: snapshotId || 'current',
    options,
    target: { kind: 'metric', metric: options.metric },
  });
}

/** 解析当前有效基线编号（支持显式不对比与自动匹配当前式神首项）。 */
export function resolveEffectiveBaselineId(
  baselineId: string,
  options: readonly BaselineLoadoutOption[],
): string {
  if (baselineId === 'none') return '';
  if (baselineId && options.some((item) => item.id === baselineId)) return baselineId;
  return options.find((item) => item.matchesHero)?.id ?? '';
}

/** 计算当前选中方案与有效基线的面板差值；无匹配基线时返回 null。 */
export function computeSelectedBaselineDiff(
  candidatePieces: SoulRecord[] | undefined,
  effectiveBaselineId: string,
  baselineOptions: readonly BaselineLoadoutOption[],
  options: SearchOptions,
  snapshotId: string,
): LoadoutImprovement | null {
  if (!candidatePieces || !effectiveBaselineId) return null;
  const baseOption = baselineOptions.find((item) => item.id === effectiveBaselineId);
  if (!baseOption) return null;
  return evaluateBaselineDiff(baseOption.pieces, candidatePieces, options, snapshotId);
}
