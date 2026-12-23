/** @file 在队伍求解前重算候选，隔离跨快照、实例冲突、低于保底线及不合规方案。 */
import { evaluateLoadout } from './loadout-evaluation';
import { evaluationSoulSignature, evaluationUid } from './evaluation-identity';
import type { LoadoutEvaluation, TeamTaskPool } from './evaluation-types';

/** 一项经过核算的任务池，优先级保留调用方顺序。 */
interface PreparedTeamTask {
  /** 原任务及其可交付的六件候选。 */
  pool: TeamTaskPool;
  candidates: LoadoutEvaluation[];
}

/** 预处理结果，错误不转换为空库存。 */
export interface PreparedTeam {
  /** 合法任务、被拒绝的候选数与错误信息。 */
  tasks: PreparedTeamTask[];
  rejected: number;
  error: string | null;
}

/**
 * 核算任务池并校验同一实例的一致性。
 * @param pools 任务按目标优先级排列，不修改原数组。
 * @returns 可用任务与拒绝统计。
 */
export function prepareTeamCandidates(pools: TeamTaskPool[]): PreparedTeam {
  /** result、ids 和 signatures 保留本次任务及同快照实例的唯一事实。 */
  const result: PreparedTeam = { tasks: [], rejected: 0, error: null };
  const ids = new Set<string>();
  const signatures = new Map<string, string>();
  const snapshot = pools[0]?.profile.snapshotId;
  if (!pools.length) return { ...result, error: '没有需要分配的任务' };
  for (const pool of pools) {
    if (
      !pool.profile.id.trim() ||
      ids.has(pool.profile.id) ||
      !snapshot?.trim() ||
      pool.profile.snapshotId !== snapshot
    )
      return { ...result, error: '任务重复或混用了不同库存快照' };
    if (
      !['complete', 'limited'].includes(pool.coverage) ||
      (pool.floor !== undefined && !Number.isFinite(pool.floor))
    )
      return { ...result, error: '候选覆盖或任务保底线非法' };
    ids.add(pool.profile.id);
    /** candidates 重算实际分数，seen 避免相同六件集合占用重复搜索预算。 */
    const candidates: LoadoutEvaluation[] = [];
    const seen = new Set<string>();
    for (const pieces of pool.candidates) {
      for (const soul of pieces) {
        /** uid 与 signature 识别同一件是否在其他候选中被改写。 */
        const uid = evaluationUid(soul.uid);
        if (uid === null) continue;
        const signature = evaluationSoulSignature(soul);
        if (signatures.has(uid) && signatures.get(uid) !== signature)
          return { ...result, error: `实例 ${uid} 的属性在候选之间不一致` };
        signatures.set(uid, signature);
      }
      /** candidate 从原始六件重算，不信任缓存目标值。 */
      const candidate = evaluateLoadout(pieces, pool.profile);
      if (candidate.status === 'invalid')
        return {
          ...result,
          error: `任务 ${pool.profile.id} 候选非法：${candidate.reasons.join('；')}`,
        };
      if (candidate.status !== 'valid' || candidate.score! < (pool.floor ?? -Infinity)) {
        result.rejected++;
        continue;
      }
      /** key 只合并相同六件的不同排列，不合并属性相同的其他实例。 */
      const key = JSON.stringify([...candidate.uids].sort());
      if (!seen.has(key)) candidates.push(candidate);
      seen.add(key);
    }
    candidates.sort((left, right) => right.score! - left.score!);
    result.tasks.push({ pool, candidates });
  }
  return result;
}
