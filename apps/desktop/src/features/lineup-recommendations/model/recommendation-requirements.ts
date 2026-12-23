/** @file 将原稿明确写出的技能策略和等级关联到对应成员，不把 X4X 当作锁定技能。 */

/** 成员要求只记录原文可核对的行动和技能等级。 */
interface MemberRequirement {
  /** 顶部行动策略，未声明时默认妖术。 */
  readonly action?: string;
  /** 技能等级要求，X 代表原稿未限定的等级。 */
  readonly skills?: string;
}

/** 按资料稳定编号及规范成员名关联，避免同名阵容或简称误套要求。 */
const requirements: Readonly<Record<string, Readonly<Record<string, MemberRequirement>>>> = {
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

/** 获取原稿要求。@param entryId 资料稳定编号。@param memberName 规范成员名。@returns 策略及等级，未注明时使用展示默认值。 */
export function recommendationRequirement(
  entryId: string,
  memberName: string,
): { action: string; skills: string | null } {
  /** requirement 只匹配当前方案内的同一成员，不按相近姓名猜测。 */
  const requirement = requirements[entryId]?.[memberName];
  return { action: requirement?.action ?? '妖术', skills: requirement?.skills ?? null };
}
