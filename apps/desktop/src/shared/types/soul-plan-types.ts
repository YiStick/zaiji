/** @file 定义快照中的游戏御魂配装及其队伍绑定，保留游戏方案槽位顺序。 */

/** 一条已保存的御魂配装，可以独立存在，也可以绑定多个队伍中的式神。 */
export interface SavedSoulPlan {
  /** 游戏方案槽的原始序号，从 1 开始，跳过空槽后可能不连续。 */
  readonly index: number;
  /** 游戏内保存的名称，未命名或未读取时允许为空。 */
  readonly name: string | null;
  /** 同一快照中的御魂实例编号，空位保留 null。 */
  readonly uids: readonly (string | null)[];
  /** 绑定关系；空数组表示未绑定队伍，null 表示关系未读取。 */
  readonly bindings: readonly SoulPlanBinding[] | null;
}

/** 关联队伍和具体式神实例，不按名称或式神类型合并。 */
interface SoulPlanBinding {
  /** 绑定的式神实例和队伍编号。 */
  readonly heroUid: string;
  readonly teamId: string;
}

/** 游戏御魂方案的原始分组，分组和组内方案均使用原顺序。 */
export interface SavedSoulPlanGroup {
  /** 游戏分组编号和原始名称，允许不同分组同名。 */
  readonly id: string;
  readonly name: string;
  /** 本组引用的原始方案序号，未配置方案的分组保留空数组。 */
  readonly planIndices: readonly number[];
}
