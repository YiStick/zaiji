/** @file 阵容配置到御魂计算器的纯类型契约、游戏指标编号映射与整队请求转换。 */
import type { TeamRelation } from './evaluation-types';
import { createPanelBonus } from './panel';
import type { PanelBonus, PanelStats } from './panel';
import type {
  Constraint,
  DamageBonusMode,
  DamageBonusOptions,
  Metric,
  SearchOptions,
  SetGroupRule,
} from './search-types';
import type { TeamSearchMember, TeamSearchRequest } from './team-search';

/** 浏览器 sessionStorage 交接键名。 */
export const LINEUP_HANDOFF_STORAGE_KEY = 'zaiji:soul-calculator:lineup-handoff:v1';

/** 同窗口内实时通知御魂计算器接收新方案的自定义事件名。 */
export const LINEUP_HANDOFF_EVENT = 'zaiji:soul-calculator-handoff';

/** 游戏阵容助手常见计算指标编号（1~12）到本引擎 Metric 的映射。 */
export const gameMetricIdToMetric: Readonly<Record<number, Metric>> = {
  1: 'damage',
  2: 'hpDamage',
  3: 'defenseDamage',
  4: 'healing',
  5: 'shield',
  6: 'damageExpectation',
  7: 'speed',
  8: 'critDamage',
  9: 'attack',
  10: 'hp',
  11: 'effectHit',
  12: 'effectResist',
};

/** 游戏 #TA# 长码两件套属性枚举到 suitDirections 方向名的映射。 */
export const gameTwoPieceEnumToDirection: Readonly<Record<number, string>> = {
  0: '攻击套',
  1: '暴击套',
  2: '暴击伤害',
  4: '命中套',
  5: '抵抗套',
  6: '生命套',
  7: '防御套',
};

/** 单个式神从阵容配置带入御魂计算器的完整条件。 */
export interface LineupHandoffMember {
  /** 成员稳定编号（如 slot-1），供跨成员关系引用。 */
  id: string;
  /** 可选图鉴编号与展示名。 */
  heroId?: string;
  heroName: string;
  /** 期望星级、等级与觉醒状态。 */
  star: number;
  level: number;
  awake: 'awake' | 'unawakened' | 'none';
  /** 可选已预填基础面板；缺省时由计算器按式神形态载入官网基准面板。 */
  base?: PanelStats;
  /** 计算目标与套装/主属性/上下限/额外属性条件。 */
  metric: Metric;
  sets: { id: string; count: number }[];
  setGroups?: SetGroupRule[];
  mainAttrs: Record<number, string[]>;
  constraints: Constraint[];
  extra?: Partial<PanelBonus>;
  maxLevel?: boolean;
  sixStarOnly?: boolean;
  unequippedOnly?: boolean;
  excludeInPlan?: boolean;
  damageBonusMode?: DamageBonusMode;
  damageBonusOptions?: DamageBonusOptions;
  floor?: number;
  requiredUids?: string[];
  note?: string;
}

/** 阵容配置一键送入御魂计算器的交接载荷。 */
export interface LineupHandoffPayload {
  /** 协议版本。 */
  version: 1;
  /** 发送时间戳（ISO 字符串）。 */
  createdAt: string;
  /** 来源模块标识。 */
  source: 'lineup-configurations' | 'team-presets' | 'manual';
  /** 单人预填模式或整队联合配装模式。 */
  mode: 'single' | 'team';
  /** 来源阵容标题与可选档位名称。 */
  lineupTitle: string;
  variantName?: string;
  /** 1~5 名式神的计算条件，按优化优先级排列。 */
  members: LineupHandoffMember[];
  /** 跨成员相对配速或面板约束。 */
  relations: TeamRelation[];
  /** 可选全局排除御魂 UID。 */
  excludedUids?: string[];
}

/**
 * 将交接中的单个成员与已解析裸面板转为可直接提交计算的 SearchOptions。
 * @param member 交接成员条件。
 * @param base 式神裸面板。
 * @param limit 单人组合搜索上限，默认 1000000。
 * @returns 完整的单人 SearchOptions。
 */
export function handoffMemberToSearchOptions(
  member: LineupHandoffMember,
  base: PanelStats,
  limit = 1000000,
): SearchOptions {
  return {
    base,
    extra: createPanelBonus(member.extra),
    metric: member.metric,
    constraints: member.constraints,
    sets: member.sets,
    setGroups: member.setGroups,
    mainAttrs: member.mainAttrs,
    maxLevel: member.maxLevel ?? true,
    sixStarOnly: member.sixStarOnly ?? false,
    unequippedOnly: member.unequippedOnly ?? false,
    excludeInPlan: member.excludeInPlan ?? false,
    damageBonusMode: member.damageBonusMode ?? 'panel',
    damageBonusOptions: member.damageBonusOptions,
    limit,
    resultLimit: 15,
  };
}

/**
 * 将整队交接载荷转换为整队联合配装请求，供 searchTeamSouls 或 Web Worker 执行。
 * @param payload 已验证的交接载荷。
 * @param snapshotId 当前库存快照标识。
 * @param resolveBase 按成员解析裸面板的函数。
 * @returns 完整的 TeamSearchRequest。
 */
export function handoffToTeamSearchRequest(
  payload: LineupHandoffPayload,
  snapshotId: string,
  resolveBase: (member: LineupHandoffMember) => PanelStats,
): TeamSearchRequest {
  const members: TeamSearchMember[] = payload.members.map((member) => ({
    id: member.id,
    name: member.heroName,
    heroId: member.heroId,
    options: handoffMemberToSearchOptions(member, member.base ?? resolveBase(member)),
    floor: member.floor,
    requiredUids: member.requiredUids,
  }));
  return {
    snapshotId,
    members,
    relations: payload.relations,
    excludedUids: payload.excludedUids,
    candidateLimit: 15,
  };
}
