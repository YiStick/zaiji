/** @file 验证整批满级御魂排除后的任务保留证据，只产生人工复核结果，不执行弃置。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import soulCatalog from '../../../shared/catalog/data/soul-catalog.json';
import { keys, soulBonus } from './search-attributes';
import { allocateTeam } from './team-allocation';
import type { TeamAllocationOptions } from './team-allocation';
import { evaluationSoulSignature, evaluationUid } from './evaluation-identity';
import type { TeamAllocation, TeamTaskPool } from './evaluation-types';

/** 清理所需状态来自实际读取或明确人工确认，不能从预设是否出现推断。 */
export interface RemovalPieceState {
  /** 已知锁定与当前装备状态；未知保留 null。 */
  locked: boolean | null;
  equipped: boolean | null;
  /** 该实例资料和已启用用途是否完整覆盖。 */
  coverageComplete: boolean;
  /** 极速、稀缺主属性、其他任务或用户保留等显式保护理由。 */
  protectedReasons: readonly string[];
}

/** 整批复核结果始终保留范围，不将人工候选称作自动安全弃置。 */
export interface RemovalReview {
  /** 仅对已声明的面板任务作证，不代表全游戏用途或实战伤害保证。 */
  scope: 'declared-panel-tasks';
  /** 保护、缺资料、无保留证据、可在限定范围内人工复核或输入错误。 */
  status: 'protected' | 'needs-data' | 'no-witness' | 'reviewable-in-scope' | 'invalid';
  /** 本次整批排除实例及说明。 */
  uids: string[];
  reasons: string[];
  /** 排除整批后仍可同时满足任务的真实配装证据。 */
  witness: TeamAllocation | null;
}

/**
 * 排除整批候选后验证同一快照的全部必需任务，禁止相互作为将被清掉的替代品。
 * @param inventory 当前完整库存。
 * @param uids 请求复核的满级实例。
 * @param states 逐实例真实状态与保护项。
 * @param pools 有明确保底指标的已启用任务。
 * @param options 队伍关系与预算。
 * @returns 仅限已声明用途的人工复核结果。
 */
export function reviewRemovalBatch(
  inventory: SoulRecord[],
  uids: string[],
  states: ReadonlyMap<string, RemovalPieceState>,
  pools: TeamTaskPool[],
  options: TeamAllocationOptions = {},
): RemovalReview {
  /** report 和 byUid 保留原始批次，重复身份立即报错。 */
  const report: RemovalReview = {
    status: 'invalid',
    scope: 'declared-panel-tasks',
    uids,
    reasons: [],
    witness: null,
  };
  const byUid = new Map<string, SoulRecord>();
  for (const soul of inventory) {
    /** uid 是后续整批排除和候选一致性检查的唯一身份。 */
    const uid = evaluationUid(soul.uid);
    if (uid === null || byUid.has(uid)) {
      report.reasons.push('库存实例身份缺失或重复');
      return report;
    }
    byUid.set(uid, soul);
  }
  if (!uids.length || new Set(uids).size !== uids.length || uids.some((uid) => !byUid.has(uid))) {
    report.reasons.push('清理批次为空、重复或包含库存以外实例');
    return report;
  }
  for (const uid of uids) {
    /** soul 与 state 分别保留读取事实和明确确认的状态，未知不按 false 处理。 */
    const soul = byUid.get(uid)!;
    const state = states.get(uid);
    if (
      soul.strongLevel !== 15 ||
      state?.locked ||
      state?.equipped ||
      state?.protectedReasons.length
    ) {
      report.status = 'protected';
      report.reasons.push(`${uid}：未满级、锁定、在用或具备保护用途`);
      return report;
    }
    if (
      !state ||
      state.locked !== false ||
      state.equipped !== false ||
      state.coverageComplete !== true ||
      !Object.hasOwn(soulCatalog, String(soul.suitId)) ||
      Object.keys(soul.baseAttrs ?? {}).length === 0 ||
      !soulBonus(soul) ||
      [...Object.keys(soul.baseAttrs ?? {}), ...Object.keys(soul.randomAttrs ?? {})].some(
        (key) => !Object.values(keys).includes(key),
      )
    ) {
      report.status = 'needs-data';
      report.reasons.push(`${uid}：状态或用途覆盖未确认`);
      return report;
    }
  }
  if (
    !pools.length ||
    pools.some((pool) => pool.floor === undefined || !Number.isFinite(pool.floor))
  ) {
    report.status = 'needs-data';
    report.reasons.push('需要明确任务和不得降低的保底指标');
    return report;
  }
  /** 候选必须来自当前真实库存，不能靠虚构替代品提供保留证据。 */
  for (const pool of pools)
    for (const pieces of pool.candidates)
      for (const soul of pieces) {
        /** uid 必须指向当前库存中的同值实例，不能使用虚构替代品。 */
        const uid = evaluationUid(soul.uid);
        if (
          uid === null ||
          !byUid.has(uid) ||
          evaluationSoulSignature(soul) !== evaluationSoulSignature(byUid.get(uid)!)
        ) {
          report.reasons.push('任务候选与当前库存不一致');
          return report;
        }
      }
  report.witness = allocateTeam(pools, {
    ...options,
    excludedUids: [...new Set([...(options.excludedUids ?? []), ...uids])],
  });
  if (report.witness.status === 'invalid') {
    report.reasons.push(...report.witness.reasons);
    return report;
  }
  report.status = report.witness.selected.length ? 'reviewable-in-scope' : 'no-witness';
  report.reasons.push(
    report.status === 'reviewable-in-scope'
      ? '已找到整批排除后仍满足全部已声明任务的联合配装；仍需人工复核'
      : '没有找到整批排除后的保留证据，不能据此清理',
  );
  return report;
}
