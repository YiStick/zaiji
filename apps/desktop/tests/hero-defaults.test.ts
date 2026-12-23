/** @file 验证等级联动、当前账号的最高实例默认和缺失数据的回退。 */
import { expect, it } from 'vitest';
import type { CharacterRecord } from '../src/shared/types/character-types';
import {
  defaultHeroChoice,
  normalizeHeroSelection,
} from '../src/features/soul-calculator/model/hero-defaults';
import {
  clampHeroLevel,
  heroLevelRange,
  isHeroStar,
} from '../src/features/soul-calculator/model/hero-levels';

it('五星30至35、六星35至40；三星四星保留真实低等级实例', () => {
  expect([2, 3, 4, 5, 6].map(heroLevelRange)).toEqual([
    { min: 1, max: 20 },
    { min: 1, max: 25 },
    { min: 1, max: 30 },
    { min: 30, max: 35 },
    { min: 35, max: 40 },
  ]);
  expect(clampHeroLevel(6, 32)).toBe(35);
  expect(clampHeroLevel(5, 40)).toBe(35);
  expect(clampHeroLevel(5, 20)).toBe(30);
  expect(clampHeroLevel(4, 12)).toBe(12);
  expect(clampHeroLevel(6, NaN)).toBe(40);
  expect(clampHeroLevel(6, 36.5)).toBe(36);
  for (const value of [0, 1, 7, 5.5, '6', null, undefined, Infinity])
    expect(isHeroStar(value)).toBe(false);
  expect(() => heroLevelRange(1)).toThrow('二至六星');
});

it('按编号匹配，最高星级优先，再取同星级最高等级及对应觉醒；不修改快照', () => {
  /** 混合字符串编号、别名、其他式神及重复实例，验证按身份而非显示名称关联。 */
  const heroes: readonly CharacterRecord[] = Object.freeze([
    { heroId: 389, star: 5, level: 35, awake: 1 },
    { heroId: 389, star: 6, level: 35, awake: 1 },
    { heroId: '389', name: '自定义别名', star: 6, level: 38, awake: 0 },
    { heroId: 200, star: 6, level: 40, awake: 1 },
  ]);
  const before = JSON.stringify(heroes);
  expect(defaultHeroChoice('须佐之男', heroes)).toEqual({
    selection: { name: '须佐之男', star: 6, level: 38, awake: 'unawakened' },
    source: 'owned',
  });
  expect(
    defaultHeroChoice('须佐之男', [...heroes, { heroId: 389, star: 6, level: 38, awake: 1 }])
      .selection.awake,
  ).toBe('awake');
  expect(JSON.stringify(heroes)).toBe(before);
});

it('未持有、未读取或无有效实例时默认六星40级，SP没有觉醒形态', () => {
  for (const heroes of [
    undefined,
    null,
    [],
    [
      { heroId: 389, star: 6, level: 32 },
      { heroId: 389, star: 5, level: 36 },
      { heroId: 389, star: 7, level: 40 },
      { heroId: 389, star: 5.5, level: 35 },
      { heroId: 389, star: 6, level: null },
      { heroId: 389, star: 6, level: NaN },
      { heroId: 389, star: 6, level: 35.5 },
      { heroId: 389, level: 40 },
    ],
  ]) {
    expect(defaultHeroChoice('须佐之男', heroes)).toEqual({
      selection: { name: '须佐之男', star: 6, level: 40, awake: 'awake' },
      source: 'fallback',
    });
  }
  expect(defaultHeroChoice('少羽大天狗', []).selection).toEqual({
    name: '少羽大天狗',
    star: 6,
    level: 40,
    awake: 'none',
  });
  expect(defaultHeroChoice('', []).source).toBe('manual');
  expect(normalizeHeroSelection({ name: '须佐之男', star: 1, level: 32, awake: 'none' })).toEqual({
    name: '须佐之男',
    star: 6,
    level: 35,
    awake: 'awake',
  });
});

it('账号中三星四星低等级记录可作为默认，五星等级来自该实例', () => {
  expect(
    defaultHeroChoice('桃花妖', [{ heroId: 200, star: 4, level: 12, awake: 0 }]).selection,
  ).toMatchObject({ star: 4, level: 12, awake: 'unawakened' });
  expect(
    defaultHeroChoice('须佐之男', [{ heroId: 389, star: 5, level: 32, awake: 1 }]).selection,
  ).toMatchObject({ star: 5, level: 32 });
});
