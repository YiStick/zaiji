/** @file 覆盖式神逐点离线面板解码、按星级等级加载与平安志规则方案无截断转换边界。 */
import { describe, expect, it } from 'vitest';
import {
  decodePanel,
  decodeTable,
  type HeroReference,
} from '../src/features/soul-calculator/hero-panels/panel-data';
import {
  heroReferences,
  loadHeroPanel,
  referencePanel,
  referenceRarity,
} from '../src/features/soul-calculator/model/hero-reference';
import {
  convertPingAnZhiPreset,
  countRulePresetSets,
} from '../src/features/soul-discard/model/rule-preset-pinganzhi';

describe('式神离线面板与平安志规则转换边界', () => {
  it('decodePanel 与 decodeTable 覆盖合法解码、非数组、长度错位、负值与非法星级表', () => {
    const row = [3000, 11000, 420, 115, 0.1, 1.5, 0, 0];
    expect(decodePanel(row)).toMatchObject({ attack: 3000, speed: 115, critDamage: 1.5 });
    expect(decodePanel([1, 2, 3])).toBeNull();
    expect(decodePanel([-1, 0, 0, 0, 0, 0, 0, 0])).toBeNull();
    expect(decodePanel('bad')).toBeNull();

    const validStars = [2, 3, 4, 5, 6].map((star) =>
      Array.from({ length: star * 5 + 10 }, () => [...row]),
    );
    expect(decodeTable({ id: '361', awake: true, stars: validStars }, '361', true)).not.toBeNull();
    expect(decodeTable(null, '361', true)).toBeNull();
    expect(decodeTable({ id: '999', awake: true, stars: validStars }, '361', true)).toBeNull();
    expect(decodeTable({ id: '361', awake: false, stars: validStars }, '361', true)).toBeNull();
    expect(decodeTable({ id: '361', awake: true, stars: [] }, '361', true)).toBeNull();
    const brokenStars = validStars.map((list, idx) => (idx === 0 ? list.slice(0, 5) : list));
    expect(decodeTable({ id: '361', awake: true, stars: brokenStars }, '361', true)).toBeNull();
  });

  it('hero-reference 覆盖稀有度查询、面板校验、按星级等级异步加载与越界异常', async () => {
    const first = heroReferences[0];
    expect(referenceRarity(first.name)).toBe(first.rarity);
    expect(referenceRarity('不存在式神')).toBe('未知');
    expect(referencePanel(first).attack).toBeGreaterThan(0);
    expect(() =>
      referencePanel({ ...first, panel: [1, 2] as unknown as HeroReference['panel'] }),
    ).toThrow('资料损坏');

    const loaded = await loadHeroPanel(first.id, 5, 35, first.canAwaken);
    expect(loaded.attack).toBeGreaterThan(0);
    await expect(loadHeroPanel(first.id, 1, 10, true)).rejects.toThrow('超出范围');
    await expect(loadHeroPanel(first.id, 6, 41, true)).rejects.toThrow('超出范围');
    await expect(loadHeroPanel('non-existent-id', 6, 40, true)).rejects.toThrow('没有此式神形态');

    /** 式神顺序按品级（UR→SP→SSR→SR→R→N）及官方编号降序（新式神优先）排列。 */
    const rankMap: Record<string, number> = { UR: 0, SP: 1, SSR: 2, SR: 3, R: 4, N: 5 };
    for (let i = 1; i < heroReferences.length; i += 1) {
      const prev = heroReferences[i - 1];
      const curr = heroReferences[i];
      const prevRank = rankMap[prev.rarity];
      const currRank = rankMap[curr.rarity];
      expect(prevRank).toBeLessThanOrEqual(currRank);
      if (prevRank === currRank) {
        expect(Number(prev.id)).toBeGreaterThanOrEqual(Number(curr.id));
      }
    }
  });

  it('convertPingAnZhiPreset 与 countRulePresetSets 覆盖空规则、单属性极限、描述解析与套数统计', () => {
    expect(() => convertPingAnZhiPreset({})).toThrow('缺少有效的 rules');
    expect(() => convertPingAnZhiPreset({ rules: [null, { scoring: {} }] })).toThrow(
      '没有可导入的有效规则',
    );

    const converted = convertPingAnZhiPreset({
      author: '测试作者',
      rawDescription: '平安志导出说明',
      rules: [
        null,
        {
          id: 'r-ext',
          name: '极速规则',
          rawLabel: '用途说明：二号位冲极速。其余备注',
          candidateUses: ['speed.extreme.1'],
          selector: {
            setIds: ['招财猫', '不存在套装'],
            slotMainPairs: [
              null,
              { slot: 2, mainAttribute: 'speedAdditionVal' },
              { slot: 9, main: 'bad' },
            ],
            requiredSubstats: { allOf: ['speedAdditionVal', 123] },
            forbiddenSubstats: ['defenseAdditionVal'],
          },
          scoring: {
            coreAttributes: [],
            generalAttributes: ['speedAdditionVal'],
          },
        },
        {
          selector: { setIds: [] },
          scoring: {
            coreAttributes: ['critRateAdditionVal', 'critPowerAdditionVal'],
            generalAttributes: ['attackAdditionRate', 'critRateAdditionVal'],
          },
        },
      ],
    });
    expect(converted.preset.name).toContain('测试作者');
    expect(converted.preset.groups).toHaveLength(2);
    expect(converted.preset.groups[0].extremeSingleAttr).toBe(true);
    expect(converted.preset.groups[0].ruleTier).toBe('L3');
    expect(countRulePresetSets([converted.preset.groups[0]])).toBe(1);
    expect(countRulePresetSets(converted.preset.groups)).toBeGreaterThan(50);
  });
});
