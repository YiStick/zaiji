/** @file 校验实时及历史快照中的队伍预设，兼容扩展 AI 技能目标字典，区分未读取、损坏与真实空列表。 */
import type {
  PresetLoadout,
  TeamPreset,
  TeamPresetData,
  TeamPresetGroup,
} from '../../../shared/types/team-preset-types';

/** 扩展目标锁定/特殊 AI 策略归一化哨兵索引（在 `presetActionLabel` 中稳定展示为「锁定特殊技能」）。 */
export const EXTENDED_LOCKED_AI_SKILL_INDEX = 99;

/** 判断普通对象。 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** 判断稳定编号。 */
function isId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

/** 校验成员装备来源。 */
function isLoadout(value: unknown): value is PresetLoadout {
  if (!isRecord(value)) return false;
  return (
    ['preset', 'none', 'current', 'unknown'].some((source) => source === value.source) &&
    (value.uids === null ||
      (Array.isArray(value.uids) && value.uids.every((uid: unknown) => uid === null || isId(uid))))
  );
}

/** 归一化单个 AI 技能策略字段：兼容非负整数、负整数特殊标记与真实游戏产出的扩展锁定目标字典。 */
function normalizeAiSkillValue(raw: unknown): number | null | 'invalid' {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'number') {
    if (!Number.isSafeInteger(raw)) return 'invalid';
    return raw >= 0 ? raw : EXTENDED_LOCKED_AI_SKILL_INDEX;
  }
  if (isRecord(raw)) return EXTENDED_LOCKED_AI_SKILL_INDEX;
  return 'invalid';
}

/** 校验并归一化单支队伍记录（不原地修改外部输入对象）。 */
function normalizeTeam(value: unknown): TeamPreset | null {
  if (
    !isRecord(value) ||
    !isId(value.id) ||
    typeof value.name !== 'string' ||
    (value.onmyojiUid !== null && !isId(value.onmyojiUid)) ||
    (value.hunlingUid !== undefined && value.hunlingUid !== null && !isId(value.hunlingUid)) ||
    !Array.isArray(value.heroUids) ||
    !value.heroUids.every((uid: unknown) => uid === null || isId(uid)) ||
    !isRecord(value.loadouts) ||
    !Object.values(value.loadouts).every(isLoadout)
  ) {
    return null;
  }
  const onmyojiAi = normalizeAiSkillValue(value.onmyojiAiSkill);
  if (onmyojiAi === 'invalid') return null;

  let heroAi: readonly (number | null)[] | null | undefined;
  if (value.heroAiSkills === undefined || value.heroAiSkills === null) {
    heroAi = value.heroAiSkills;
  } else if (Array.isArray(value.heroAiSkills)) {
    const mapped: (number | null)[] = [];
    for (const entry of value.heroAiSkills) {
      const clean = normalizeAiSkillValue(entry);
      if (clean === 'invalid') return null;
      mapped.push(clean);
    }
    heroAi = mapped;
  } else {
    return null;
  }

  return {
    id: value.id,
    name: value.name,
    heroUids: value.heroUids,
    onmyojiUid: value.onmyojiUid,
    ...(value.hunlingUid !== undefined ? { hunlingUid: value.hunlingUid } : {}),
    loadouts: value.loadouts as Readonly<Record<string, PresetLoadout>>,
    ...(value.onmyojiAiSkill !== undefined ? { onmyojiAiSkill: onmyojiAi } : {}),
    ...(heroAi !== undefined ? { heroAiSkills: heroAi } : {}),
  };
}

/** 校验分组与游戏内顺序。 */
function isGroup(value: unknown): value is TeamPresetGroup {
  return (
    isRecord(value) &&
    isId(value.id) &&
    typeof value.name === 'string' &&
    Array.isArray(value.teamIds) &&
    value.teamIds.every(isId)
  );
}

/** 页面读取状态，未读取、损坏与真实零队伍严格区分。 */
export type PresetReadState =
  | { readonly status: 'missing' | 'invalid' }
  | { readonly status: 'ready'; readonly data: TeamPresetData };

/** 解析快照预设。@param value 外部原始值或旧快照缺失值。@returns 校验归一化后的数据或明确状态。 */
export function parseTeamPresets(value: unknown): PresetReadState {
  if (value === null || value === undefined) return { status: 'missing' };
  if (
    !isRecord(value) ||
    !Array.isArray(value.groups) ||
    !Array.isArray(value.teams) ||
    !value.groups.every(isGroup) ||
    (value.equipmentError !== null && typeof value.equipmentError !== 'string')
  ) {
    return { status: 'invalid' };
  }
  const teams: TeamPreset[] = [];
  for (const rawTeam of value.teams) {
    const clean = normalizeTeam(rawTeam);
    if (!clean) return { status: 'invalid' };
    teams.push(clean);
  }
  const groups = value.groups;
  const ids = new Set(teams.map((team) => team.id));
  if (
    ids.size !== teams.length ||
    new Set(groups.map((group) => group.id)).size !== groups.length ||
    groups.some((group) => group.teamIds.some((id) => !ids.has(id)))
  ) {
    return { status: 'invalid' };
  }
  return { status: 'ready', data: { groups, teams, equipmentError: value.equipmentError } };
}
