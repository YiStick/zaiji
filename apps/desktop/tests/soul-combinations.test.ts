/** @file 核对4+2、散件、三首领及只带四件套等真实搭配，不用机械件数代替组合含义。 */
import { expect, it } from 'vitest';
import soulCatalog from '../src/shared/catalog/data/soul-catalog.json';
import type { SoulRecord } from '../src/shared/types/account-types';
import { summarizeSoulCombination } from '../src/features/team-presets/model/soul-combination';

/** 名称到套装编号来自真实目录，夹具不包含账号御魂实例。 */
const suitIds = new Map(Object.entries(soulCatalog).map(([id, name]) => [name, id]));

/** 创建匿名装备。@param names 按六个号位排列的套装名。@returns 有真实套装类别的匿名御魂。 */
function souls(names: string[]): SoulRecord[] {
  return names.map((name, index) => ({
    uid: `test-soul-${index}`,
    name,
    suitId: suitIds.get(name) ?? `unknown-${index}`,
    equipId: (index + 11) * 10000 + 6,
  }));
}

it('普通4+2可配普通两件或首领两件，真实六件同套保留同套4+2含义', () => {
  expect(
    summarizeSoulCombination(souls(['破势', '破势', '破势', '破势', '荒骷髅', '荒骷髅'])),
  ).toEqual({ name: '破势 · 荒骷髅', pattern: '4+2' });
  expect(
    summarizeSoulCombination(souls(['火灵', '火灵', '火灵', '火灵', '招财猫', '招财猫'])),
  ).toEqual({ name: '火灵 · 招财猫', pattern: '4+2' });
  expect(summarizeSoulCombination(souls(Array(6).fill('火灵')))).toEqual({
    name: '火灵',
    pattern: '同套4+2',
  });
});

it('区分4+2散件、全散件、普通2+2+2和仅四件火灵', () => {
  expect(summarizeSoulCombination(souls(['破势', '破势', '破势', '破势', '火灵', '涂佛']))).toEqual(
    { name: '破势 · 散件', pattern: '4+2散件' },
  );
  expect(
    summarizeSoulCombination(souls(['破势', '火灵', '涂佛', '针女', '招财猫', '地藏像'])),
  ).toEqual({ name: '散件', pattern: '6件散件' });
  expect(summarizeSoulCombination(souls(['破势', '破势', '火灵', '火灵', '涂佛', '涂佛']))).toEqual(
    { name: '散件', pattern: '2+2+2' },
  );
  expect(summarizeSoulCombination(souls(Array(4).fill('火灵')))).toEqual({
    name: '火灵',
    pattern: '4件套',
  });
  expect(summarizeSoulCombination([]).name).toBe('无御魂');
});

it('三种首领识别为三套效果，同一种首领四件不当成普通四件套', () => {
  expect(
    summarizeSoulCombination(
      souls(['荒骷髅', '荒骷髅', '土蜘蛛', '土蜘蛛', '鬼灵歌伎', '鬼灵歌伎']),
    ),
  ).toEqual({ name: '荒骷髅 · 土蜘蛛 · 鬼灵歌伎', pattern: '三套首领' });
  expect(
    summarizeSoulCombination(souls(['荒骷髅', '荒骷髅', '荒骷髅', '荒骷髅', '火灵', '火灵']))
      .pattern,
  ).toBe('首领套＋散件');
  expect(summarizeSoulCombination(souls(['未知御魂'])).pattern).toBe('套装类型未核实');
});
