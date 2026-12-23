/** @file 技能展示数据结构及升级状态判定辅助函数（兼容账号读取技能与图鉴技能资料）。 */

/** 单个技能等级的说明记录。 */
export interface SkillDisplayLevel {
  /** 技能等级。 */
  readonly level: number;
  /** 当前等级的技能描述。 */
  readonly description?: string;
  /** 消耗的鬼火数量。 */
  readonly cost?: number | null;
  /** 升级后增加的效果。 */
  readonly upgrade?: string | null;
}

/** 技能关联状态或变化技能效果定义。 */
export interface SkillDisplayEffect {
  /** 效果名称。 */
  readonly name: string;
  /** 效果说明。 */
  readonly description: string;
  /** 变化技能逐级升级参考。 */
  readonly upgrades?: Readonly<Record<string, string>>;
}

/** 技能详细参考资料。 */
export interface SkillDisplayDetail {
  /** 基础说明正文。 */
  readonly baseDescription?: string;
  /** 对应式神编号。 */
  readonly heroId?: string;
  /** 技能编号。 */
  readonly id?: string;
  /** 是否觉醒版本。 */
  readonly awakened?: boolean;
  /** 技能名称。 */
  readonly name?: string;
  /** 技能类型（如普攻/主动/被动）。 */
  readonly type?: string;
  /** 技能图标地址。 */
  readonly icon?: string | null;
  /** 各等级说明与升级资料。 */
  readonly levels?: readonly SkillDisplayLevel[];
  /** 关联状态与变化效果。 */
  readonly effects?: Readonly<Record<string, SkillDisplayEffect>>;
  /** 是否不可升级。 */
  readonly ungradable?: boolean;
  /** 说明来源或缺失备注。 */
  readonly descriptionNote?: string;
  /** 图标来源或缺失备注。 */
  readonly iconNote?: string;
}

/** 技能列表与浮层共用的单项技能展示模型。 */
export interface SkillDisplayItem {
  /** 技能唯一编号。 */
  readonly id: string;
  /** 账号读取到的等级，未知或未持有时为 null。 */
  readonly level: number | null;
  /** 技能名称。 */
  readonly name?: string;
  /** 是否未持有该式神。 */
  readonly unowned?: boolean;
  /** 是否不可升级技能。 */
  readonly noLevel?: boolean;
  /** 是否为联结技能。 */
  readonly link?: boolean;
  /** 可联结形态说明。 */
  readonly targets?: string;
  /** 技能参考资料。 */
  readonly detail?: SkillDisplayDetail;
}

/** 单级升级效果展示状态。 */
export type SkillUpgradeStatus = "当前等级" | "已生效" | "未达到" | "参考";

/**
 * 获取可升级技能已有资料中的全部升级说明；联结或不可升级技能返回空列表。
 * @param skill 技能等级、持有状态与参考资料。
 * @returns 大于 1 级且含升级文案的等级记录列表。
 */
export function getSkillUpgrades(
  skill: SkillDisplayItem,
): readonly SkillDisplayLevel[] {
  const levels = skill.detail?.levels ?? [];
  if (skill.link || skill.noLevel) return [];
  return levels.filter((item) => item.level > 1 && Boolean(item.upgrade));
}

/**
 * 根据真实技能等级判定某一级升级效果的生效状态。
 * @param skill 技能状态信息。
 * @param level 待判断的升级等级。
 * @returns 当前等级、已生效、未达到或参考。
 */
export function getUpgradeStatus(
  skill: SkillDisplayItem,
  level: number,
): SkillUpgradeStatus {
  if (skill.unowned || skill.level == null || skill.level < 1) return "参考";
  if (level === skill.level) return "当前等级";
  return level < skill.level ? "已生效" : "未达到";
}

/**
 * 生成技能列表项的无障碍可读标签。
 * @param skill 技能项。
 * @param displayName 解析后的技能名称。
 * @returns 完整中文无障碍标签。
 */
export function resolveSkillAriaLabel(
  skill: SkillDisplayItem,
  displayName: string,
): string {
  if (skill.link) return `${displayName}，联结技能，无等级`;
  if (skill.noLevel) return `${displayName}，无法升级`;
  if (skill.level) return `${displayName}，${skill.level}级`;
  return `${displayName}，等级未知`;
}

/**
 * 生成技能浮层元信息中的等级说明文案。
 * @param skill 技能项。
 * @returns 等级或持有状态说明。
 */
export function resolveSkillMetaLevelText(skill: SkillDisplayItem): string {
  if (skill.link) return "无等级";
  if (skill.noLevel) return "无法升级";
  if (skill.level) return `${skill.level}级`;
  return skill.unowned ? "未持有 · 1级资料" : "等级未知 · 1级资料";
}
