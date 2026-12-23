/** @file 校验实时及历史快照中的队伍预设，区分旧快照缺失、损坏和真实空列表。 */
import type {
  PresetLoadout,
  TeamPreset,
  TeamPresetData,
  TeamPresetGroup,
} from '../../../shared/types/team-preset-types';

/** 判断普通对象。@param value 外部输入。@returns 可按键读取的对象。 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** 判断稳定编号。@param value 外部编号。@returns 非空字符串是否成立。 */
function isId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

/** 校验成员装备来源。@param value 单个装备记录。@returns 是否符合跨语言契约。 */
function isLoadout(value: unknown): value is PresetLoadout {
  if (!isRecord(value)) return false;
  return (
    ['preset', 'none', 'current', 'unknown'].some((source) => source === value.source) &&
    (value.uids === null ||
      (Array.isArray(value.uids) && value.uids.every((uid: unknown) => uid === null || isId(uid))))
  );
}

/** 校验队伍原始成员和装备。@param value 队伍记录。@returns 是否能安全显示。 */
function isTeam(value: unknown): value is TeamPreset {
  if (!isRecord(value)) return false;
  return (
    isId(value.id) &&
    typeof value.name === 'string' &&
    (value.onmyojiUid === null || isId(value.onmyojiUid)) &&
    (value.hunlingUid === undefined || value.hunlingUid === null || isId(value.hunlingUid)) &&
    Array.isArray(value.heroUids) &&
    value.heroUids.every((uid: unknown) => uid === null || isId(uid)) &&
    isRecord(value.loadouts) &&
    Object.values(value.loadouts).every(isLoadout) &&
    (value.onmyojiAiSkill === undefined ||
      value.onmyojiAiSkill === null ||
      (typeof value.onmyojiAiSkill === 'number' &&
        Number.isSafeInteger(value.onmyojiAiSkill) &&
        value.onmyojiAiSkill >= 0)) &&
    (value.heroAiSkills === undefined ||
      value.heroAiSkills === null ||
      (Array.isArray(value.heroAiSkills) &&
        value.heroAiSkills.every(
          (index: unknown) =>
            index === null ||
            (typeof index === 'number' && Number.isSafeInteger(index) && index >= 0),
        )))
  );
}

/** 校验分组与游戏内顺序。@param value 分组记录。@returns 是否具有完整稳定编号。 */
function isGroup(value: unknown): value is TeamPresetGroup {
  return (
    isRecord(value) &&
    isId(value.id) &&
    typeof value.name === 'string' &&
    Array.isArray(value.teamIds) &&
    value.teamIds.every(isId)
  );
}

/** 页面读取状态，未知与真实零队伍不能混淆。 */
export type PresetReadState =
  | { readonly status: 'missing' | 'invalid' }
  | { readonly status: 'ready'; readonly data: TeamPresetData };

/** 解析快照预设。@param value 外部原始值或旧快照缺失值。@returns 校验后的数据或明确状态。 */
export function parseTeamPresets(value: unknown): PresetReadState {
  if (value === null || value === undefined) return { status: 'missing' };
  if (
    !isRecord(value) ||
    !Array.isArray(value.groups) ||
    !Array.isArray(value.teams) ||
    !value.groups.every(isGroup) ||
    !value.teams.every(isTeam) ||
    (value.equipmentError !== null && typeof value.equipmentError !== 'string')
  ) {
    return { status: 'invalid' };
  }
  /** groups、teams 保留原数组；编号集合校验重复与丢失引用，防止错关联成员。 */
  const groups = value.groups;
  const teams = value.teams;
  const ids = new Set(teams.map((team) => team.id));
  if (
    ids.size !== teams.length ||
    new Set(groups.map((group) => group.id)).size !== groups.length ||
    groups.some((group) => group.teamIds.some((id) => !ids.has(id)))
  )
    return { status: 'invalid' };
  return { status: 'ready', data: { groups, teams, equipmentError: value.equipmentError } };
}
