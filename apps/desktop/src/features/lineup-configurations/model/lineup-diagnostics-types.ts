/**
 * @file 定义阵容配置的配速排序节点、规则体检条目与账号练度核验契约。
 */

/** 自动配速链中的单个排位节点。 */
export interface SpeedOrderItem {
  /** 槽位标识（slot-1~slot-5 或 onmyoji）。 */
  readonly slotId: string;
  /** 是否为阴阳师节点。 */
  readonly isOnmyoji: boolean;
  /** 展示名称。 */
  readonly label: string;
  /** 式神或角色编号。 */
  readonly entityId: number | null;
  /** 速度下限与上限；无设置时为 null。 */
  readonly minSpeed: number | null;
  readonly maxSpeed: number | null;
  /** 用于排序的参考速度值。 */
  readonly sortSpeed: number;
  /** 是否存在区间倒挂或与相邻位重叠冲突。 */
  readonly hasConflict: boolean;
}

/** 规则体检严重级别。 */
export type LineupRuleSeverity = 'error' | 'warning' | 'info';

/** 底部「问题 N」实时规则检查单条结果。 */
export interface LineupRuleIssue {
  /** 稳定条目编号。 */
  readonly id: string;
  /** 规则代码。 */
  readonly code:
    | 'MISSING_ORB_PROVIDER'
    | 'SPEED_BOUND_INVERTED'
    | 'SPEED_ORDER_OVERLAP'
    | 'DPS_CRIT_BELOW_100'
    | 'INCOMPLETE_SOUL_CONFIG'
    | 'TA_COMPAT_DIFF'
    | 'ACCOUNT_HERO_MISSING'
    | 'ACCOUNT_STAR_LOW'
    | 'ACCOUNT_SKILL_LOW'
    | 'ACCOUNT_HUNLING_MISSING';
  /** 严重级别。 */
  readonly severity: LineupRuleSeverity;
  /** 问题分类来源。 */
  readonly category: 'offline-rule' | 'ta-compat' | 'account-health';
  /** 简短标题。 */
  readonly title: string;
  /** 详细说明与修复建议。 */
  readonly detail: string;
  /** 关联槽位标识，用于点击跳转高亮；队伍级问题为 null。 */
  readonly slotId: string | null;
}

/** 单个槽位结合账号快照的练度体检状态。 */
export interface SlotAccountHealth {
  /** 槽位标识。 */
  readonly slotId: string;
  /** 核验状态。 */
  readonly status: 'ready' | 'warning' | 'missing' | 'unlinked';
  /** 简短徽标文案。 */
  readonly label: string;
  /** 详细差异说明。 */
  readonly detail: string;
  /** 账号中匹配到的最高练度式神星级与技能等级。 */
  readonly ownedStar: number | null;
  readonly ownedSkills: readonly number[] | null;
}
