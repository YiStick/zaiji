/** @file 验证整份官网逐级资料和已核对的关键形态，防止回退到取整或插值。 */
import { expect, it } from 'vitest';
import { decodePanel, decodeTable } from '../src/features/soul-calculator/hero-panels/panel-data';
import {
  heroReferences,
  loadHeroPanel,
  referencePanel,
} from '../src/features/soul-calculator/model/hero-reference';
import { verifyHeroPanels } from '../tools/hero-panels/verify';

it('官网全部 277 位式神、471 种形态、70,650 个逐级面板均完整且哈希一致', () => {
  expect(verifyHeroPanels()).toEqual({ heroes: 277, tables: 471, points: 70650 });
});

it('已觉醒须佐准确区分五星35级、六星35级和六星40级', async () => {
  const five = await loadHeroPanel('389', 5, 35, true);
  const six = await loadHeroPanel('389', 6, 35, true);
  const max = await loadHeroPanel('389', 6, 40, true);
  expect(five).toMatchObject({ attack: 2498.6, hp: 8368.72, speed: 112 });
  expect(six).toMatchObject({ attack: 3179.05, hp: 9533.65 });
  expect(max).toMatchObject({ attack: 4154, hp: 11734.76, critDamage: 1.5 });
  expect(referencePanel(heroReferences.find((hero) => hero.id === '389')!)).toEqual(max);
  expect((await loadHeroPanel('389', 2, 1, false)).attack).toBe(184.15);
  expect((await loadHeroPanel('389', 2, 1, true)).attack).toBe(196.85);
});

it('拒绝不存在的等级、形态以及损坏面板，不用其他等级替代', async () => {
  for (const [star, level] of [
    [1, 1],
    [7, 1],
    [2, 21],
    [6, 0],
    [5, 35.5],
  ])
    await expect(loadHeroPanel('389', star, level, true)).rejects.toThrow('超出范围');
  await expect(loadHeroPanel('315', 6, 40, true)).rejects.toThrow('没有此式神形态');
  for (const value of [null, [], Array(8).fill(-1), Array(8).fill(Infinity), Array(8).fill('0')])
    expect(decodePanel(value)).toBeNull();
  for (const value of [
    null,
    {},
    { id: '389', awake: true, stars: [] },
    { id: '389', awake: false, stars: [] },
    { id: '389', awake: true, stars: Array(5).fill([]) },
  ])
    expect(decodeTable(value, '389', true)).toBeNull();
});
