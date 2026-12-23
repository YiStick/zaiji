/** @file 定义游戏读取技能、图鉴技能与技能展示资料的共同结构。 */

/** 账号或图鉴记录中保存的一项技能。 */
export interface SkillRecord {
  /** 账号实例中的技能编号。 */
  skill_id?: string | number;
  /** 图鉴资料中的技能编号。 */
  id?: string | number;
  /** 账号实例读取到的技能等级。 */
  level?: number | string | null;
  /** 图鉴技能名称。 */
  name?: string;
}

/** 单个技能等级的说明。 */
interface SkillLevel {
  /** 此条说明对应的技能等级。 */
  level: number;
  /** 当前等级的技能描述。 */
  description?: string;
  /** 消耗的鬼火数量。 */
  cost?: number | null;
  /** 升级后的效果。 */
  upgrade?: string | null;
}

/** 游戏资料中的技能效果定义。 */
interface SkillEffect {
  /** 效果名称。 */
  name: string;
  /** 效果的详细说明。 */
  description: string;
  /** 变化技能的逐级升级参考；不擅自合并为满级效果。 */
  upgrades?: Record<string, string>;
}

/** 按式神、技能编号和觉醒状态区分的参考资料。 */
export interface SkillDetail {
  /** 官网基础正文；当前效果还必须结合实际等级对应的升级说明读取。 */
  baseDescription?: string;
  /** 对应的式神或角色编号。 */
  heroId?: string;
  /** 技能编号。 */
  id?: string;
  /** 是否为觉醒后版本。 */
  awakened?: boolean;
  /** 技能名称。 */
  name?: string;
  /** 技能类型。 */
  type?: string;
  /** 技能图标地址。 */
  icon?: string | null;
  /** 不同等级的技能资料。 */
  levels?: SkillLevel[];
  /** 技能关联效果。 */
  effects?: Record<string, SkillEffect>;
  /** 技能无法升级的标志。 */
  ungradable?: boolean;
  /** 技能说明来源或缺失说明。 */
  descriptionNote?: string;
  /** 图标来源或缺失说明。 */
  iconNote?: string;
}

/** 该式神图鉴中列出的技能及资料的觉醒状态。 */
export interface SkillHeroCatalog {
  /** 图鉴技能对应的觉醒状态。 */
  awakened?: boolean;
  /** 图鉴按展示顺序列出的技能。 */
  skills?: SkillRecord[];
}

/** 页面用于技能展示的式神汇总数据。 */
export interface SkillHeroRow {
  /** 式神类型编号。 */
  heroId: number | string;
  /** 实际持有数量。 */
  count?: number;
  /** 稀有度。 */
  rarity?: string | null;
  /** 账号中读取的觉醒标记。 */
  awake?: number | null;
  /** 账号中读取的技能。 */
  skills?: SkillRecord[] | null;
}

/** 返回界面的单项技能及其资料。 */
export interface DisplaySkill {
  /** 技能编号。 */
  id: string;
  /** 读取到的等级，未知时为空。 */
  level: number | null;
  /** 图鉴技能名称。 */
  name?: string;
  /** 账号未持有该式神。 */
  unowned?: boolean;
  /** 是否为不可升级技能。 */
  noLevel?: boolean;
  /** 是否为 UR 联结技能。 */
  link?: boolean;
  /** 可联结的式神形态。 */
  targets?: string;
  /** 技能参考资料。 */
  detail?: SkillDetail;
}

/** 按角色编号和技能编号索引的技能名称表。 */
export type SkillNames = Record<string, Record<string, string>>;
