/** @file 定义面板提升、队伍分配与清理复核的规则输入，不承诺完整战斗模拟。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import type { PanelStats } from './panel';
import type { Metric, SearchOptions } from './search-types';

/** 目标明确区分现有面板指标与普通可暴击事件的简化期望。 */
type EvaluationTarget =
  | { kind: 'metric'; metric: Metric }
  | { kind: 'ordinary-expectation'; source: 'attack' | 'hp' | 'defense'; critBonus: number };

/** 一个式神在同一库存快照下的任务，特殊技能需要另行核实对应模型。 */
export interface EvaluationProfile {
  /** 任务编号，同时区分同名式神的不同用途。 */
  id: string;
  /** 非空库存快照标识，不跨快照混配。 */
  snapshotId: string;
  /** 完整基础面板、额外属性和硬限制。 */
  options: SearchOptions;
  /** 对应面板目标，不将它命名为最终实战伤害。 */
  target: EvaluationTarget;
  /** 用户要求固定使用的御魂实例，缺失时不合格。 */
  requiredUids?: string[];
}

/** 单套核算结果，非法、缺失、未达条件分别表达。 */
export interface LoadoutEvaluation {
  /** 可行性状态。 */
  status: 'valid' | 'infeasible' | 'incomplete' | 'invalid';
  /** 任务和快照归属。 */
  profileId: string;
  snapshotId: string;
  /** 固定评价范围为面板，不自动升级为完整战斗结论。 */
  scope: 'panel';
  /** 真实六件实例和原始输入。 */
  uids: string[];
  pieces: SoulRecord[];
  /** 数据可核算时保留面板和目标值；不可行也可提供缺口参考。 */
  panel: PanelStats | null;
  score: number | null;
  /** 缺失或未达条件的解释。 */
  reasons: string[];
}

/** 队伍任务池；前十五套等有限备选属于 limited。 */
export interface TeamTaskPool {
  /** 任务的同场景评价输入。 */
  profile: EvaluationProfile;
  /** 已生成的六件备选，分配前仍重新核算。 */
  candidates: SoulRecord[][];
  /** 不允许降低到此指标以下，默认不额外设限。 */
  floor?: number;
  /** 来源是否穷尽所有可行配装，仅作为覆盖信息。 */
  coverage: 'complete' | 'limited';
}

/** 跨成员面板关系：左值与右值乘 scale 再加 offset 比较。 */
export interface TeamRelation {
  /** 两端任务与面板字段。 */
  left: string;
  leftStat: keyof PanelStats;
  right: string;
  rightStat: keyof PanelStats;
  /** 严格与包含等号的边界分开。 */
  operator: 'gt' | 'gte' | 'lt' | 'lte';
  /** 默认比例一、偏移零；顺序裕量由任务显式提供。 */
  scale?: number;
  offset?: number;
}

/** 有限候选池内的联合分配，不称完整库存的全局最优。 */
export interface TeamAllocation {
  /** 搜索完成、有解截断、池内无解、预算内无解或输入错误。 */
  status:
    | 'optimal-in-pools'
    | 'feasible-in-pools'
    | 'no-solution-in-pools'
    | 'budget-without-solution'
    | 'invalid';
  /** 按输入任务优先级排列的配装，有解时覆盖全部任务。 */
  selected: LoadoutEvaluation[];
  /** 始终以候选池为求解范围。 */
  scope: 'candidate-pools';
  /** 访问次数、是否截断、被拒绝的候选数及有限池数量。 */
  visited: number;
  truncated: boolean;
  rejected: number;
  limitedPools: number;
  /** 未提供成员保底线时只作探索，不能声称所有成员不退步。 */
  unboundedTasks: string[];
  /** 输入错误或覆盖限制的说明。 */
  reasons: string[];
}
