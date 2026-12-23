/** @file 覆盖共享 15 项指标目录与式神/阴阳师真实技能槽位、行动锁及等级上限规范化纯模型。 */
import { describe, expect, it } from 'vitest';
import type { DisplaySkill, SkillDetail } from '../src/shared/catalog/skill-model';
import {
  SOUL_ALL_CONSTRAINT_METRICS,
  SOUL_BASE_CONSTRAINT_METRICS,
  SOUL_EXTRA_BONUS_FIELDS,
  SOUL_METRICS,
  getSoulMetricMeta,
  isPercentSoulMetric,
  isSoulDamageBonusMetric,
} from '../src/shared/model/soul-metric-catalog';
import {
  clampSkillLevel,
  isAiSkillValidForHero,
  normalizeHeroSkillLevels,
  resolveHeroSkillSlots,
  resolveOnmyojiSkillLocks,
} from '../src/features/lineup-configurations/model/lineup-skill-meta';

/** 构造测试用 DisplaySkill。@param id 编号。@param name 名称。@param type 类型。@param maxLv 上限。@param link 联结标记。@returns 展示技能。 */
function mkSkill(id: string, name: string, type?: string, maxLv = 5, link = false): DisplaySkill {
  const detail: SkillDetail | undefined =
    type === undefined
      ? undefined
      : {
          id,
          name,
          type,
          levels: Array.from({ length: maxLv }, (_, idx) => ({ level: idx + 1 })),
        };
  return { id, name, level: null, link, detail };
}

describe('共享指标目录与式神/阴阳师技能元数据模型', () => {
  it('共享指标目录包含完整 15 项指标、15 项约束与 11 项额外属性且判定正确', () => {
    expect(SOUL_METRICS).toHaveLength(15);
    expect(SOUL_BASE_CONSTRAINT_METRICS).toHaveLength(8);
    expect(SOUL_ALL_CONSTRAINT_METRICS).toHaveLength(15);
    expect(SOUL_EXTRA_BONUS_FIELDS).toHaveLength(11);
    expect(getSoulMetricMeta('defense')?.targetName).toBe('最高防御');
    expect(isPercentSoulMetric('hitPlusResist')).toBe(true);
    expect(isPercentSoulMetric('defense')).toBe(false);
    expect(isSoulDamageBonusMetric('damage')).toBe(true);
    expect(isSoulDamageBonusMetric('defense')).toBe(false);
  });

  it('resolveHeroSkillSlots 准确区分 0/1/2/3/UR4 技能、被动不可锁、觉醒差异与阿修罗特例', () => {
    expect(resolveHeroSkillSlots(null, true, [])).toEqual([]);

    /** 2 技能且二技能不可升级（如天邪鬼赤）。 */
    const twoSlots = resolveHeroSkillSlots(405, false, [
      mkSkill('4051', '肉弹战车', '普攻', 5),
      mkSkill('4052', '挑衅', '主动', 1),
    ]);
    expect(twoSlots.map((s) => [s.slotIndex, s.maxLevel, s.ungradable, s.lockable])).toEqual([
      [1, 5, false, true],
      [2, 1, true, true],
    ]);
    expect(normalizeHeroSkillLevels([5, 5, 5], twoSlots)).toEqual([5, 1]);

    /** 不见岳：觉醒后 3 技能（#2被动不可锁）；未觉醒仅 2 技能（#2 detail 为空被过滤）。 */
    const bjySkills = [
      mkSkill('3791', '重峦', '普攻', 5),
      mkSkill('3792', '古山之神', undefined, 5),
      mkSkill('3793', '水宿山行', '主动', 5),
    ];
    const bjyUnawake = resolveHeroSkillSlots(379, false, bjySkills);
    expect(bjyUnawake.map((s) => [s.slotIndex, s.id, s.aiPolicy])).toEqual([
      [1, '3791', 's1'],
      [2, '3793', 's2'],
    ]);
    const bjyAwake = resolveHeroSkillSlots(
      379,
      true,
      bjySkills,
      new Map([['3792', { id: '3792', name: '古山之神', type: '被动', levels: [{ level: 5 }] }]]),
    );
    expect(bjyAwake.map((s) => [s.slotIndex, s.type, s.lockable])).toEqual([
      [1, '普攻', true],
      [2, '被动', false],
      [3, '主动', true],
    ]);
    expect(isAiSkillValidForHero('auto', bjyAwake)).toBe(true);
    expect(isAiSkillValidForHero('s2', bjyAwake)).toBe(false);
    expect(isAiSkillValidForHero('s3', bjyAwake)).toBe(true);
    expect(isAiSkillValidForHero('s4', bjyAwake)).toBe(false);
    expect(isAiSkillValidForHero(12, bjyAwake)).toBe(false);
    expect(isAiSkillValidForHero('s3', [])).toBe(true);
    expect(isAiSkillValidForHero('s4', [])).toBe(false);

    /** 阿修罗 #2（3642）官网误标为普攻，特例强制纠正为被动不可锁；三尾狐支持 6 级上限。 */
    const asura = resolveHeroSkillSlots(364, true, [
      mkSkill('3641', '红莲诛灭', '普攻', 5),
      mkSkill('3642', '天魔威压', '普攻', 5),
      mkSkill('3643', '炼狱虐杀', '主动', 5),
    ]);
    expect(asura[1]?.type).toBe('被动');
    expect(asura[1]?.lockable).toBe(false);
    expect(clampSkillLevel(9, 6)).toBe(6);
    expect(clampSkillLevel(Number.NaN, 0)).toBe(1);
    expect(normalizeHeroSkillLevels([6, 5, 6], [])).toEqual([6, 5, 6]);
    expect(normalizeHeroSkillLevels([], [])).toEqual([1, 1, 1]);

    /** UR 大天狗(611) 合并 6114/6115 别名后共 4 槽且 #4 可锁 s4；UR 妖刀(593) 联结被动不可锁。 */
    const urTengu = resolveHeroSkillSlots(611, true, [
      mkSkill('6111', '劲羽', '普攻', 5),
      mkSkill('6112', '心羽之佑', '主动', 5),
      mkSkill('6113', '万风钧落', '主动', 5),
      mkSkill('6114', '羽影相合', '主动', 1),
      mkSkill('6115', '羽影相合', '被动', 1),
    ]);
    expect(urTengu).toHaveLength(4);
    expect(urTengu[3]?.aiPolicy).toBe('s4');
    expect(isAiSkillValidForHero('s4', urTengu)).toBe(true);

    const urYoto = resolveHeroSkillSlots(593, true, [
      mkSkill('5931', '锋芒前奏', '普攻', 5),
      mkSkill('5932', '霞光小调', '主动', 5),
      mkSkill('5933', '午夜猎歌', '主动', 5),
      mkSkill('reference-link-593', '追猎新章', '联结', 1, true),
    ]);
    expect(urYoto[3]?.lockable).toBe(false);
    expect(isAiSkillValidForHero('s4', urYoto)).toBe(false);

    /** 阴阳师/英杰仅输出妖术 + 锁普攻 + 最多 2 个已携带技能，绝无锁四。 */
    const onmyojiLocks = resolveOnmyojiSkillLocks([
      { id: 1008, name: '言灵·星' },
      { id: 1005, name: '符咒·灭' },
    ]);
    expect(onmyojiLocks.map((item) => item.value)).toEqual(['auto', 's1', 's2', 's3']);
    expect(onmyojiLocks[2]?.skillName).toBe('言灵·星');
    expect(resolveOnmyojiSkillLocks([]).map((item) => item.value)).toEqual(['auto', 's1']);
  });
});
