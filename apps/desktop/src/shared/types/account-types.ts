/** @file 定义游戏客户端读取结果与表格展示数据。 */
import type { SkillRecord } from '../catalog/skill-model';
import type { AssetItem, RealmCard } from './asset-types';
import type { CharacterRecord } from './character-types';
import type { SavedSoulPlan, SavedSoulPlanGroup } from './soul-plan-types';
import type { TeamPresetData } from './team-preset-types';
import type { FosterIncome, RawFosterRecords, VersionActivity } from './workbench-types';

/** 已检测到的游戏客户端。 */
export interface GameClient {
  /** 游戏进程编号。 */
  pid: number;
  /** 已核实托管窗口的标题；普通客户端或标题不可用时缺失。 */
  window_title?: string;
}

/** 读取到的御魂实例。 */
export interface SoulRecord {
  /** 实例标识。 */
  uid?: string | number | null;
  /** 御魂类型编号。 */
  equipId?: number | null;
  /** 套装编号。 */
  suitId?: number | string | null;
  /** 游戏返回的御魂名称。 */
  name?: string | null;
  /** 强化等级。 */
  strongLevel?: number | null;
  /** 游戏真实锁定、当前装备、收藏和弃置状态；旧快照缺失时保持未知。 */
  lock?: boolean | null;
  inHero?: boolean | null;
  love?: boolean | null;
  garbage?: boolean | null;
  /** 是否属于游戏完整御魂方案库（界面的“方案中”）；包含未绑定队伍的方案，缺失表示未知。 */
  inPlan?: boolean | null;
  /** 首领御魂单件固有属性编号，未读取时为空。 */
  singleAttr?: number | null;
  /** 强化后的主属性。 */
  baseAttrs?: Record<string, unknown> | null;
  /** 强化后的副属性。 */
  randomAttrs?: Record<string, unknown> | null;
  /** 副属性逐次生成和强化的游戏原始记录。 */
  randomAttrRolls?: unknown;
}

/** 账号持有的契灵实例。 */
export interface HunlingRecord {
  /** 实例标识。 */
  uid: string;
  /** 契灵类型编号。 */
  id?: number | string | null;
  /** 游戏配置中的类型名称。 */
  name?: string | null;
  /** 当前等级及星级。 */
  lv?: number | null;
  star?: number | null;
  /** 是否为稀有外观。 */
  shiny?: boolean | null;
  /** 锁定状态，缺失不等于未锁定。 */
  lock?: boolean | null;
  /** 术印编号，顺序和重复项均保留。 */
  marks?: (number | string | null)[] | null;
  /** 术印组编号。 */
  mark_gid?: number | null;
}
/** 成就奖励的物品名称和数量。 */
export interface AchievementReward {
  /** 游戏物品编号、名称和数量。 */
  id: number;
  name?: string | null;
  amount: number;
}
/** 游戏记录的永久成就及奖励。 */
interface AchievementRecord {
  /** 游戏成就编号、名称和条件。 */
  id: number;
  name?: string | null;
  description?: string | null;
  /** 完成及奖励领取状态；属性缺失时为 null（未知）。 */
  finished?: boolean | null;
  claimed?: boolean | null;
  /** 游戏记录的当前进度、目标与点数。 */
  current?: number | null;
  total?: number | null;
  points?: number | null;
  /** 成就配置中的奖励物品。 */
  rewards: AchievementReward[];
}
/** 角色空间收藏徽章。 */
export interface BadgeRecord {
  /** 游戏徽章编号、名称、类别及描述。 */
  id: number;
  name?: string | null;
  category?: string | null;
  description?: string | null;
  /** 游戏徽章详情中的应援式神编号，缺失表示未读取。 */
  supportId?: number | string | null;
  /** 游戏配置中的原始图标路径。 */
  iconName?: string | null;
}

/** 读取到的账号快照，缺失分类不等于空列表。 */
export interface AccountSnapshot {
  /** 角色名称。 */
  name?: string | null;
  /** 读取结果提供的受限本地角色头像地址（本地静态资产或受限本地头像协议）。 */
  avatar_url?: string | null;
  /** 当前佩戴头像框的游戏配置编号（headSkin），旧快照可能未读取。 */
  avatar_frame_id?: number | null;
  /** 当前佩戴头像框对应的外观道具编号（head_skin.itemid），默认框或旧快照可能为空。 */
  avatar_frame_item_id?: number | null;
  /** 账号等级。 */
  level?: number | null;
  /** 区服编号。 */
  server_id?: number | string | null;
  /** 合区前的角色所属区服；旧快照可能未读取。 */
  old_server_id?: number | string | null;
  /** 对玩家展示的角色编号。 */
  short_id?: number | string | null;
  /** 游戏记录的累计签到天数，未读取时为空。 */
  signTotal?: number | null;
  /** 风姿百物记录中的风姿度。 */
  gracefulScore?: number | null;
  /** 当前个人斗技积分。 */
  pvpScore?: number | null;
  /** 快照采集时间。 */
  captured_at?: string | null;
  /** 分类读取错误。 */
  errors?: Record<string, string> | null;
  /** 式神、阴阳师和英杰实例。 */
  heroes?: CharacterRecord[] | null;
  /** 游戏历史收录的式神类型编号；旧快照缺失时保持未知，不从当前持有推断。 */
  collected_hero_ids?: Array<number | string> | null;
  /** 御魂实例。 */
  souls?: SoulRecord[] | null;
  /** 契灵实例，缺失表示未读取。 */
  hunlings?: HunlingRecord[] | null;
  /** 游戏内队伍预设；旧快照缺失时提示重新读取，不当作空队伍。 */
  team_presets?: TeamPresetData | null;
  /** 已保存的御魂配装，包含未绑定队伍的方案；旧快照没有完整列表。 */
  soul_plans?: readonly SavedSoulPlan[] | null;
  /** 游戏方案库的分组资料，未提供时不推断分组与顺序。 */
  soul_plan_groups?: readonly SavedSoulPlanGroup[] | null;
  /** 账号资源。 */
  items?: AssetItem[] | null;
  /** 成就和角色空间徽章；缺失表示未读取。 */
  achievements?: AchievementRecord[] | null;
  badges?: BadgeRecord[] | null;
  /** 结界卡实例。 */
  realm_cards?: RealmCard[] | null;
  /** 全部已结算且未领取的寄养奖励；旧快照缺失时保持未读取。 */
  unclaimed_foster_reward?: FosterIncome | null;
  /** 纸人手札中的我的寄养记录与好友寄养记录；旧快照缺失时保持未读取。 */
  foster_records?: RawFosterRecords | null;
  /** 游戏公共活动日历配置；空数组表示已读取但没有固定时间活动。 */
  activity_calendar?: VersionActivity[] | null;
}

/** 读取页使用的表格行，字段随数据分类变化。 */
export interface DataRow {
  /** 动态列的原始值，展示前须按实际类型处理。 */
  [key: string]: unknown;
  /** 式神或角色类型编号。 */
  heroId?: number | string;
  /** 角色实例标识。 */
  heroUid?: number | string | null;
  /** 资源或汇总标识。 */
  id?: number | string | null;
  /** 实例标识。 */
  uid?: number | string | null;
  /** 展示名称。 */
  name?: string | null;
  /** 式神标准名称。 */
  canonicalName?: string;
  /** 式神头像。 */
  avatar?: string | null;
  /** 御魂图标。 */
  soulIcon?: string | null;
  /** 御魂卡片使用原始记录，不将搜索用的格式化文字反推为属性数值。 */
  sourceSoul?: SoulRecord;
  /** 御魂装备类型。 */
  equipId?: number | null;
  /** 御魂位置。 */
  position?: string;
  /** 主属性原始值。 */
  baseAttrsRaw?: Record<string, unknown> | null;
  /** 副属性原始值。 */
  randomAttrsRaw?: Record<string, unknown> | null;
  /** 副属性逐次生成和强化的游戏原始记录。 */
  randomAttrRolls?: unknown;
  /** 式神稀有度。 */
  rarity?: string | null;
  /** 实际持有数量。 */
  count?: number;
  /** 碎片数量。 */
  amount?: number;
  /** 是否为联动式神。 */
  isCollaboration?: boolean;
  /** 无法识别的结界卡星级数量。 */
  unknownStar?: number;
  /** 账号技能记录。 */
  skills?: SkillRecord[] | null;
  /** 游戏读取的觉醒状态。 */
  awake?: number | null;
  /** 参考技能名称。 */
  referenceSkills?: string[];
}

/** 某个客户端最近一次读取状态。 */
export interface ClientStatus {
  /** 当前读取状态。 */
  state: 'reading' | 'success' | 'partial' | 'failed';
  /** 失败时的错误文本。 */
  error?: string;
}
