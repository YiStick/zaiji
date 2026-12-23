/** @file 定义游戏内队伍预设、原始分组顺序、预设契灵及式神御魂来源。 */

/** 具体式神实例的装备来源，缺失绑定配置时不能擅自回退。 */
export interface PresetLoadout {
  /** 只展示 preset；none 为未配置，unknown 为读取失败，current 仅兼容旧快照并忽略其装备。 */
  readonly source: 'preset' | 'none' | 'unknown' | 'current';
  /** 御魂实例编号；null 为未读取，空数组为明确未装备。 */
  readonly uids: readonly (string | null)[] | null;
}

/** 游戏中的一个队伍预设，成员只按实例编号关联。 */
export interface TeamPreset {
  /** 游戏内稳定队伍编号及原始名称。 */
  readonly id: string;
  readonly name: string;
  /** 游戏内式神成员顺序；空位保留 null。 */
  readonly heroUids: readonly (string | null)[];
  /** 阴阳师或英杰实例编号，未设置时为空。 */
  readonly onmyojiUid: string | null;
  /** 预设绑定的契灵实例；null 表示无需契灵，缺失表示旧读取器未提供该字段。 */
  readonly hunlingUid?: string | null;
  /** 按具体成员编号索引的装备，不按式神类型合并。 */
  readonly loadouts: Readonly<Record<string, PresetLoadout>>;
  /** 队伍保存的阴阳师与式神行动策略；旧快照缺失时默认妖术。 */
  readonly onmyojiAiSkill?: number | null;
  readonly heroAiSkills?: readonly (number | null)[] | null;
}

/** 游戏原始分组，保留同名分组和原始顺序。 */
export interface TeamPresetGroup {
  /** 稳定分组编号、游戏原名及有序队伍编号。 */
  readonly id: string;
  readonly name: string;
  readonly teamIds: readonly string[];
}

/** 一次账号快照中读取到的全部队伍预设。 */
export interface TeamPresetData {
  /** 分组和队伍资料，空数组是真实空结果。 */
  readonly groups: readonly TeamPresetGroup[];
  readonly teams: readonly TeamPreset[];
  /** 御魂绑定配置的读取错误，null 表示读取成功。 */
  readonly equipmentError: string | null;
}
