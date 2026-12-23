/**
 * @file 阵容推荐原稿中明确注明的成员行动策略与卡技能等级要求，未注明时不猜测。
 */

/** 单个阵容内某位式神的原稿明确要求。 */
export interface LineupMemberRequirement {
  /** 行动策略文案，未注明时默认妖术。 */
  readonly action?: string;
  /** 明确注明的技能等级要求，X 表示该槽位不限等级。 */
  readonly skills?: string;
}

/** 按阵容稳定编号与规范式神名索引的原稿要求表。 */
const LINEUP_MEMBER_REQUIREMENTS: Readonly<
  Record<string, Readonly<Record<string, LineupMemberRequirement>>>
> = {
  'lineup-2883a41c': { 雪御前: { action: '锁三技能' } },
  'lineup-7648d45e': { 龙吟铃鹿御前: { skills: '技能 X/4/X' } },
  'lineup-f2c67903': { 卑弥呼: { action: '开三技能' } },
  'lineup-6bc5fa46': { 卑弥呼: { skills: '技能 X/4/X' } },
  'lineup-99faec3a': {
    龙吟铃鹿御前: { skills: '技能 X/4/X' },
    卑弥呼: { skills: '技能 X/4/X' },
  },
  'lineup-9c5edcc5': { 龙吟铃鹿御前: { action: '普攻' } },
  'lineup-fb815af8': { 鬼王酒吞童子: { skills: '技能 1/1/1' } },
  'lineup-2cc53ca0': { 卑弥呼: { action: '普攻一次后锁二技能' } },
  'lineup-d9dbb5a9': { 伊邪那美: { action: '锁普攻' } },
  'lineup-d491c80b': { 椒图: { action: '锁普攻' } },
  'lineup-6682995e': { 帝释天: { action: '妖术' } },
};

/**
 * 查询某套阵容内指定式神的原稿行动与技能要求。
 * @param lineupId 推荐阵容稳定编号。
 * @param canonicalName 图鉴规范式神名。
 * @returns 行动策略（默认妖术）与技能等级要求（未注明时为 null）。
 */
export function getLineupMemberRequirement(
  lineupId: string,
  canonicalName: string,
): { readonly action: string; readonly skills: string | null } {
  /** requirement 严格按阵容编号与规范名双重匹配。 */
  const requirement = LINEUP_MEMBER_REQUIREMENTS[lineupId]?.[canonicalName];
  return {
    action: requirement?.action ?? '妖术',
    skills: requirement?.skills ?? null,
  };
}
