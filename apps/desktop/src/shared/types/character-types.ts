/** @file 定义账号读取到的角色实例及式神图鉴展示资料。 */
import type { SkillRecord } from '../catalog/skill-model';

/** 游戏中读取到的单个角色或式神实例。 */
export interface CharacterRecord {
  /** 未参与展示的原始读取字段。 */
  [key: string]: unknown;
  /** 角色或式神类型编号。 */
  heroId: number | string;
  /** 游戏读取的名称。 */
  name?: string | null;
  /** 当前等级。 */
  level?: number | null;
  /** 当前星级。 */
  star?: number | null;
  /** 鬼武达摩当前一轮的签到天数，未读取时为空。 */
  guiwuSignDays?: number | null;
  /** 觉醒状态。 */
  awake?: number | null;
  /** 账号实例的技能等级记录。 */
  skills?: SkillRecord[] | null;
  /** 当前技能的显示顺序，等级始终从同一实例的 skills 读取。 */
  selectedSkillIds?: number[] | null;
  /** 角色实例标识，用于内部关联。 */
  heroUid?: string | number | null;
  /** 角色关联的御灵名称。 */
  spiritName?: string;
  /** 读取到的御灵等级。 */
  spiritLevel?: number | null;
}

/** 式神类型对应的图鉴资料。 */
export interface CharacterCatalogEntry {
  /** 式神名称。 */
  name?: string;
  /** 图鉴头像地址。 */
  avatar?: string | null;
  /** 稀有度。 */
  rarity?: string | null;
  /** 本作上线日期。 */
  releaseDate?: string | null;
  /** 图鉴中的技能名称。 */
  referenceSkills?: string[];
}

/** 页面按式神类型汇总后的数据行。 */
export interface HeroSummary extends CharacterRecord {
  /** 图鉴或账号中的展示名称。 */
  canonicalName: string;
  /** 图鉴头像地址。 */
  avatar: string | null;
  /** 图鉴参考技能名称。 */
  referenceSkills: string[];
  /** 当前持有状态。 */
  collected: string;
  /** 稀有度。 */
  rarity: string | null;
  /** 上线日期。 */
  releaseDate: string | null;
  /** 账号中同类型式神的数量。 */
  count: number;
  /** 是否属于本地式神图鉴，而非仅从账号读到的未知类型。 */
  isCatalogEntry: boolean;
  /** 是否为联动式神。 */
  isCollaboration?: boolean;
}
