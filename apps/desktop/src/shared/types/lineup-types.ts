/** @file 阵容公共展示资料的纯类型，供模型与组件共同使用。 */

/** 阴阳师原始立绘采用上半身取景，式神保持图鉴头像。 */
export type LineupAvatarKind = 'shikigami' | 'onmyoji';

/** 摘要只需要稳定位置标识、名称及头像资料，不持有配装或账号数据。 */
export interface LineupSummaryMember {
  /** 同名成员仍按独立位置区分。 */
  readonly id: string;
  /** 用户可读名称、头像及取景类型。 */
  readonly name: string;
  readonly avatar?: string | null;
  readonly avatarKind?: LineupAvatarKind;
  /** 任意成员或系统角色的可见占位。 */
  readonly placeholder?: string;
}
