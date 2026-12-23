/** @file 将游戏预设保存的行动策略转换为卡片标签，与当前技能等级分别展示。 */

/** 当前游戏 TAConst.AI_SKILL_INDEX 实读为 11，表示自动妖术。 */
const AUTOMATIC_SKILL_INDEX = 11;
/** 普通技能槽位只映射已经核对的 1–4 号主技能，子技能不伪装成主技能。 */
const lockedSkillLabels: Readonly<Record<number, string>> = {
  1: '锁一技能',
  2: '锁二技能',
  3: '锁三技能',
  4: '锁四技能',
};

/** 转换预设行动。@param index 游戏保存的策略索引，缺失或零表示未配置。@returns 行动标签，不作为技能等级使用。 */
export function presetActionLabel(index: number | null | undefined): string {
  if (index === null || index === undefined || index === 0 || index === AUTOMATIC_SKILL_INDEX)
    return '妖术';
  if (!Number.isSafeInteger(index) || index < 0) return '技能策略未读取';
  return lockedSkillLabels[index] ?? '锁定特殊技能';
}
