/** @file 分别验证互斥阵容的清理证据：同场队友不共用，跨不同场景允许复用保留实例。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import { reviewRemovalBatch } from './removal-review';
import type { RemovalPieceState, RemovalReview } from './removal-review';
import type { TeamTaskPool } from './evaluation-types';
import type { TeamAllocationOptions } from './team-allocation';

/** 一个同时使用组；不同组代表不同时进行的任务，可以共享御魂。 */
export interface RemovalScenario {
  /** 非空且唯一的场景标识。 */
  id: string;
  /** 该场景需要同时满足的全部成员与保底指标。 */
  pools: TeamTaskPool[];
  /** 该场景的配速关系、占用和搜索预算。 */
  options?: TeamAllocationOptions;
}

/** 覆盖全部已声明场景的复核证据，不扩展为未声明用途。 */
export interface RemovalScenariosReview {
  /** 任一场景失败会阻止整批进入人工复核。 */
  status: RemovalReview['status'];
  /** 已声明的范围与逐场景证据。 */
  scope: 'declared-panel-scenarios';
  scenarios: { id: string; review: RemovalReview }[];
  /** 全局输入错误的说明。 */
  reasons: string[];
}

/**
 * 对互斥场景逐一排除同一清理批次；不同场景不会互相抢占御魂。
 * @param inventory 唯一库存快照。
 * @param uids 整批待复核实例。
 * @param states 实际状态与完整性。
 * @param scenarios 各个同时使用组。
 * @returns 只有每个场景都有证据时才允许限定范围人工复核。
 */
export function reviewRemovalScenarios(
  inventory: SoulRecord[],
  uids: string[],
  states: ReadonlyMap<string, RemovalPieceState>,
  scenarios: RemovalScenario[],
): RemovalScenariosReview {
  /** result、ids、snapshots 保留场景身份与同一库存约束。 */
  const result: RemovalScenariosReview = {
    status: 'invalid',
    scope: 'declared-panel-scenarios',
    scenarios: [],
    reasons: [],
  };
  const ids = scenarios.map((scenario) => scenario.id);
  const snapshots = scenarios.flatMap((scenario) =>
    scenario.pools.map((pool) => pool.profile.snapshotId),
  );
  if (
    !ids.length ||
    ids.some((id) => !id.trim()) ||
    new Set(ids).size !== ids.length ||
    new Set(snapshots).size !== 1
  ) {
    result.reasons.push('场景为空、身份重复或混用了库存快照');
    return result;
  }
  for (const scenario of scenarios) {
    /** review 单独证明当前同时使用组，不抢占其他互斥场景的保留装备。 */
    const review = reviewRemovalBatch(inventory, uids, states, scenario.pools, scenario.options);
    result.scenarios.push({ id: scenario.id, review });
  }
  /** 依次保留最强阻断原因；有一个场景无证据就不合并成可复核。 */
  const priority: RemovalReview['status'][] = [
    'invalid',
    'protected',
    'needs-data',
    'no-witness',
    'reviewable-in-scope',
  ];
  result.status = priority.find((status) =>
    result.scenarios.some((item) => item.review.status === status),
  )!;
  return result;
}
