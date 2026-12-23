/** @file 联合分配候选六件套，优先满足全部任务，再按输入顺序比较目标，避免御魂抢占。 */
import { prepareTeamCandidates } from './team-candidates';
import { matchesTeamRelations, validTeamRelations } from './team-relations';
import type {
  LoadoutEvaluation,
  TeamAllocation,
  TeamRelation,
  TeamTaskPool,
} from './evaluation-types';

/** 联合分配范围和预算，不包含游戏自动换装或阵容战斗模拟。 */
export interface TeamAllocationOptions {
  /** 跨成员面板关系。 */
  relations?: TeamRelation[];
  /** 本轮不得占用的真实实例，可用于清理批次或其他已保留方案。 */
  excludedUids?: string[];
  /** 访问节点上限，默认十万，必须是正整数。 */
  maxVisited?: number;
}

/**
 * 在提供的候选池内联合寻优，不保证它等于完整库存的全局最优。
 * @param pools 全部必需任务，数组顺序就是目标的字典序优先级。
 * @param options 关系、排除实例和预算。
 * @returns 完整联合方案、搜索状态及覆盖信息。
 */
export function allocateTeam(
  pools: TeamTaskPool[],
  options: TeamAllocationOptions = {},
): TeamAllocation {
  /** report 从明确的候选范围开始，任何错误都不伪造为正常无解。 */
  const report: TeamAllocation = {
    status: 'invalid',
    selected: [],
    scope: 'candidate-pools',
    visited: 0,
    truncated: false,
    rejected: 0,
    limitedPools: pools.filter((pool) => pool.coverage === 'limited').length,
    unboundedTasks: pools.filter((pool) => pool.floor === undefined).map((pool) => pool.profile.id),
    reasons: [],
  };
  /** prepared 核算全部候选，relations 保留队伍关系，maxVisited 限制求解预算。 */
  const prepared = prepareTeamCandidates(pools);
  const relations = options.relations ?? [];
  const maxVisited = options.maxVisited ?? 100000;
  report.rejected = prepared.rejected;
  if (
    prepared.error ||
    !Number.isSafeInteger(maxVisited) ||
    maxVisited < 1 ||
    !validTeamRelations(relations, new Set(pools.map((pool) => pool.profile.id)))
  ) {
    report.reasons.push(prepared.error ?? '队伍关系或搜索预算非法');
    return report;
  }
  /** tasks 保留输入优先级；order 只调整遍历顺序，不改变目标权重。 */
  const tasks = prepared.tasks;
  const taskIndexById = new Map(tasks.map((task, idx) => [task.pool.profile.id, idx]));
  const order = [...tasks].sort((a, b) => a.candidates.length - b.candidates.length);
  const orderTaskIndices = order.map((task) => taskIndexById.get(task.pool.profile.id)!);
  const selected = new Map<string, LoadoutEvaluation>();
  const selectedByTask: (LoadoutEvaluation | undefined)[] = new Array(tasks.length);
  const used = new Set(options.excludedUids ?? []);
  /** 字典序比较当前节点乐观上界是否严格优于已有最优联合解，零数组分配。 */
  const canBeatBest = (previous: LoadoutEvaluation[]): boolean => {
    if (!previous.length) return true;
    for (let i = 0; i < tasks.length; i++) {
      const score = (selectedByTask[i] ?? tasks[i].candidates[0]).score!;
      const prevScore = previous[i].score!;
      if (score !== prevScore) return score > prevScore;
    }
    return false;
  };
  /** 逐任务枚举独立方案。@param index 本轮遍历位置。@returns 无返回值。 */
  function visit(index: number): void {
    if (report.visited >= maxVisited) {
      report.truncated = true;
      return;
    }
    report.visited++;
    /** 独立最高分只作保守上界，不把互相抢占的上界当成可交付方案。 */
    if (report.selected.length && !canBeatBest(report.selected)) return;
    if (index === order.length) {
      if (canBeatBest(report.selected)) {
        report.selected = selectedByTask.slice() as LoadoutEvaluation[];
      }
      return;
    }
    /** task 的高分候选已先排序，但必须给队友保留可行实例。 */
    const task = order[index];
    const taskIdx = orderTaskIndices[index];
    const taskId = task.pool.profile.id;
    for (const candidate of task.candidates) {
      if (candidate.uids.some((uid) => used.has(uid))) continue;
      selected.set(taskId, candidate);
      selectedByTask[taskIdx] = candidate;
      if (matchesTeamRelations(selected, relations)) {
        for (const uid of candidate.uids) used.add(uid);
        visit(index + 1);
        for (const uid of candidate.uids) used.delete(uid);
      }
      selected.delete(taskId);
      selectedByTask[taskIdx] = undefined;
      if (report.truncated) break;
    }
  }
  visit(0);
  report.status = report.selected.length
    ? report.truncated
      ? 'feasible-in-pools'
      : 'optimal-in-pools'
    : report.truncated
      ? 'budget-without-solution'
      : 'no-solution-in-pools';
  if (report.limitedPools) report.reasons.push('包含有限候选池，结论不扩展为完整库存最优或无解');
  if (report.rejected) report.reasons.push('不合规、资料缺失或低于保底线的候选已隔离');
  if (report.unboundedTasks.length)
    report.reasons.push('部分成员未设置保底线，本次只是探索分配，不表示全员不退步');
  return report;
}
