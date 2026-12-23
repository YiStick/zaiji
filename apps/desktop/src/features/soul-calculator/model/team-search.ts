/** @file 整队联合配装求解器：先分成员搜候选池，再调用 allocateTeam 防抢占求解，并在冲突时自动补搜。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import { evaluationUid } from './evaluation-identity';
import type { TeamAllocation, TeamRelation, TeamTaskPool } from './evaluation-types';
import { searchSouls } from './search';
import { searchResultLimit } from './search-ranking';
import type { SearchOptions } from './search-types';
import { allocateTeam } from './team-allocation';

/** 整队联合配装中的单个成员任务。 */
export interface TeamSearchMember {
  /** 成员唯一任务编号，跨成员关系 TeamRelation 按此关联。 */
  id: string;
  /** 展示名称（式神名或位置标签）。 */
  name: string;
  /** 可选式神图鉴编号，便于界面渲染头像。 */
  heroId?: string;
  /** 该成员的完整单人搜索条件。 */
  options: SearchOptions;
  /** 可选目标保底线，低于该分数的候选会被隔离。 */
  floor?: number;
  /** 可选固定使用的御魂 UID。 */
  requiredUids?: string[];
}

/** 整队联合配装请求参数。 */
export interface TeamSearchRequest {
  /** 当前库存快照标识，防止跨快照混配。 */
  snapshotId: string;
  /** 按字典序优化优先级排列的成员列表（通常 1~5 人）。 */
  members: TeamSearchMember[];
  /** 跨成员面板约束（如 1 速 > 2 速、主输出攻击最高）。 */
  relations?: TeamRelation[];
  /** 全队统一排除的御魂 UID（如已锁定的其他预设御魂）。 */
  excludedUids?: string[];
  /** 每名成员候选池上限（1~15，默认 15）。 */
  candidateLimit?: number;
  /** allocateTeam 联合分配节点预算（默认 100000）。 */
  maxVisited?: number;
}

/** 单名成员候选池搜索摘要，便于定位无解来源。 */
export interface TeamMemberSearchSummary {
  id: string;
  name: string;
  candidateCount: number;
  checked: number;
  truncated: boolean;
  incomplete: number;
}

/** 整队搜索进度事件。 */
export interface TeamSearchProgress {
  /** 当前阶段：单人候选生成 / 冲突补搜 / 联合分配。 */
  phase: 'candidates' | 'residual' | 'allocating';
  memberIndex: number;
  totalMembers: number;
  memberName: string;
  visited: number;
  checked: number;
}

/** 整队联合配装完整返回结果。 */
export interface TeamSearchOutcome {
  /** 防抢占联合分配结果。 */
  allocation: TeamAllocation;
  /** 每名成员独立搜索的候选数、检查数与缺失统计。 */
  memberSummaries: TeamMemberSearchSummary[];
  /** 是否因初始前 K 套互相抢占而触发了残余库存补搜。 */
  usedResidualExpansion: boolean;
}

/** 合并全队排除清单与成员独立排除清单。@param base 成员排除清单。@param extra 额外排除清单。@returns 去重列表。 */
function mergeExcluded(base?: readonly string[], extra?: readonly string[]): string[] {
  return [...new Set([...(base ?? []), ...(extra ?? [])])];
}

/** 提取一套六件御魂的合法 UID 列表。@param pieces 六件御魂。@returns 合法 UID 数组。 */
function pieceUids(pieces: readonly SoulRecord[]): string[] {
  const result: string[] = [];
  for (const piece of pieces) {
    const uid = evaluationUid(piece.uid);
    if (uid !== null) result.push(uid);
  }
  return result;
}

/**
 * 当初始候选池因顶级御魂冲突无解时，按指定顺序逐人扣除已占用御魂后补搜残余库存。
 * @param souls 完整库存。
 * @param members 成员任务。
 * @param pools 待扩充的候选池数组。
 * @param order 补搜成员下标顺序。
 * @param baseExcluded 全队基础排除清单。
 * @param limit 补搜候选数量上限。
 * @param progress 可选进度回调。
 */
function expandResidualPools(
  souls: SoulRecord[],
  members: readonly TeamSearchMember[],
  pools: TeamTaskPool[],
  order: readonly number[],
  baseExcluded: readonly string[],
  limit: number,
  progress?: (event: TeamSearchProgress) => void,
): void {
  const occupied = new Set(baseExcluded);
  for (const memberIndex of order) {
    const member = members[memberIndex];
    const pool = pools[memberIndex];
    const residualOptions: SearchOptions = {
      ...member.options,
      excludedUids: mergeExcluded(member.options.excludedUids, [...occupied]),
      resultLimit: limit,
    };
    const extra = searchSouls(souls, residualOptions, (visited, checked) => {
      progress?.({
        phase: 'residual',
        memberIndex,
        totalMembers: members.length,
        memberName: member.name,
        visited,
        checked,
      });
    });
    const found = extra.results ?? (extra.result ? [extra.result] : []);
    for (const entry of found) pool.candidates.push(entry.pieces);
    const chosen = found[0]?.pieces;
    if (chosen) {
      for (const uid of pieceUids(chosen)) occupied.add(uid);
    }
  }
}

/**
 * 执行整队防抢占联合配装搜索，支持跨成员相对速度/面板约束与大库存剪枝。
 * @param souls 当前账号完整御魂库存。
 * @param request 成员条件、跨成员关系与全局排除参数。
 * @param progress 可选的阶段进度回调。
 * @returns 完整联合分配结果及每成员候选诊断摘要。
 */
export function searchTeamSouls(
  souls: SoulRecord[],
  request: TeamSearchRequest,
  progress?: (event: TeamSearchProgress) => void,
): TeamSearchOutcome {
  const candidateLimit = searchResultLimit(request.candidateLimit ?? 15);
  const baseExcluded = request.excludedUids ?? [];
  const pools: TeamTaskPool[] = [];
  const memberSummaries: TeamMemberSearchSummary[] = [];
  for (let index = 0; index < request.members.length; index++) {
    const member = request.members[index];
    const memberOptions: SearchOptions = {
      ...member.options,
      excludedUids: mergeExcluded(member.options.excludedUids, baseExcluded),
      resultLimit: candidateLimit,
    };
    const outcome = searchSouls(souls, memberOptions, (visited, checked) => {
      progress?.({
        phase: 'candidates',
        memberIndex: index,
        totalMembers: request.members.length,
        memberName: member.name,
        visited,
        checked,
      });
    });
    const results = outcome.results ?? (outcome.result ? [outcome.result] : []);
    memberSummaries.push({
      id: member.id,
      name: member.name,
      candidateCount: results.length,
      checked: outcome.checked,
      truncated: outcome.truncated,
      incomplete: outcome.incomplete,
    });
    pools.push({
      profile: {
        id: member.id,
        snapshotId: request.snapshotId,
        options: memberOptions,
        target: { kind: 'metric', metric: memberOptions.metric },
        requiredUids: member.requiredUids,
      },
      candidates: results.map((entry) => entry.pieces),
      floor: member.floor,
      coverage: outcome.truncated || results.length >= candidateLimit ? 'limited' : 'complete',
    });
  }
  progress?.({
    phase: 'allocating',
    memberIndex: request.members.length,
    totalMembers: request.members.length,
    memberName: '整队联合分配',
    visited: 0,
    checked: 0,
  });
  let allocation = allocateTeam(pools, {
    relations: request.relations,
    excludedUids: baseExcluded,
    maxVisited: request.maxVisited,
  });
  let usedResidualExpansion = false;
  const allHaveCandidates =
    memberSummaries.length > 0 && memberSummaries.every((s) => s.candidateCount > 0);
  if (allocation.selected.length === 0 && allocation.status !== 'invalid' && allHaveCandidates) {
    usedResidualExpansion = true;
    const priorityOrder = request.members.map((_, idx) => idx);
    const tightestOrder = [...priorityOrder].sort(
      (left, right) => memberSummaries[left].candidateCount - memberSummaries[right].candidateCount,
    );
    expandResidualPools(souls, request.members, pools, priorityOrder, baseExcluded, 6, progress);
    const sameOrder = tightestOrder.every((idx, pos) => idx === priorityOrder[pos]);
    if (!sameOrder) {
      expandResidualPools(souls, request.members, pools, tightestOrder, baseExcluded, 6, progress);
    }
    allocation = allocateTeam(pools, {
      relations: request.relations,
      excludedUids: baseExcluded,
      maxVisited: request.maxVisited,
    });
  }
  return { allocation, memberSummaries, usedResidualExpansion };
}
