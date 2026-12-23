/**
 * @file 验证技能资料不会混淆觉醒状态、账号等级与图鉴信息。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'vitest';
import type { SkillHeroCatalog } from '../src/shared/catalog/skill-model.ts';
import { selectHeroSkills } from '../src/shared/catalog/skill-selection.ts';

/**
 * skills、heroes 和 names 是供边界测试使用的最小资料集。
 */
const skills = new Map([
  [
    '1',
    [
      { id: '11', awakened: true, name: '觉醒技能' },
      { id: '11', awakened: false, name: '原技能' },
    ],
  ],
]);
const heroes = new Map([['1', { awakened: true, skills: [{ id: '11', name: '图鉴技能' }] }]]);
const names = { 1: { 12: '已知名称' } };

test('持有式神使用真实等级和对应觉醒版本', () => {
  /**
   * result 为技能列表；不得使用另一个觉醒状态的说明。
   */
  const result = selectHeroSkills(
    { heroId: 1, count: 1, awake: 0, skills: [{ skill_id: 11, level: 3 }] },
    skills,
    heroes,
    names,
  );
  assert.ok(result);
  assert.equal(result[0].level, 3);
  assert.equal(result[0].detail?.name, '原技能');
});

test('未持有式神使用图鉴技能而不伪造等级', () => {
  /**
   * result 为图鉴技能列表，等级应当未知。
   */
  const result = selectHeroSkills({ heroId: 1, count: 0 }, skills, heroes, names);
  assert.ok(result);
  assert.equal(result[0].level, null);
  assert.equal(result[0].detail?.name, '觉醒技能');
});

test('祢豆子按游戏图鉴顺序展示，等级始终跟随技能编号', () => {
  /**
   * catalog 使用实际图鉴记录，row 模拟账号按不同次序返回技能。
   */
  const entries: (SkillHeroCatalog & { heroId: string })[] = JSON.parse(
    readFileSync('src/shared/catalog/data/skill-details/heroes-010.json', 'utf8'),
  );
  const catalog = new Map(entries.map((entry) => [entry.heroId, entry]));
  const row = {
    heroId: 360,
    count: 1,
    skills: [
      { skill_id: 3603, level: 3 },
      { skill_id: 9999, level: 2 },
      { skill_id: 3601, level: 1 },
      { skill_id: 3602, level: 5 },
      { skill_id: 9998, level: 4 },
    ],
  };
  /**
   * result 保留未知技能及其原次序，不因排序改变等级。
   */
  const result = selectHeroSkills(row, new Map(), catalog, {});
  assert.ok(result);
  assert.deepEqual(
    result.map((item) => [item.id, item.level]),
    [
      ['3601', 1],
      ['3602', 5],
      ['3603', 3],
      ['9999', 2],
      ['9998', 4],
    ],
  );
});

test('资料缺失不借用其他觉醒版本，素材没有技能', () => {
  /**
   * partial 为没有对应觉醒版本的技能索引。
   */
  const partial = new Map([['1', [{ id: '11', awakened: true }]]]);
  assert.equal(
    selectHeroSkills(
      { heroId: 1, count: 1, awake: 0, skills: [{ skill_id: 11, level: 1 }] },
      partial,
      heroes,
      names,
    )?.[0].detail,
    undefined,
  );
  assert.deepEqual(selectHeroSkills({ heroId: 1, rarity: '素材' }, skills, heroes, names), []);
  assert.equal(
    selectHeroSkills(
      { heroId: 1, count: 1, skills: [{ skill_id: 12, level: 1 }] },
      skills,
      heroes,
      names,
    )?.[0].name,
    '已知名称',
  );
});

test('UR 联结技能不显示等级且不会重复显示两个内部版本', () => {
  /**
   * urSkills 为含两个内部联结版本的示例；row 为读取到的式神实例。
   */
  const urSkills = new Map([
    [
      '611',
      [
        { id: '6111', awakened: false, name: '劲羽', levels: [] },
        { id: '6114', awakened: false, name: '羽影相合', levels: [] },
        { id: '6115', awakened: false, name: '羽影相合', levels: [] },
      ],
    ],
  ]);
  const row = {
    heroId: 611,
    rarity: 'UR',
    awake: 1,
    count: 1,
    skills: [
      { skill_id: 6111, level: 3 },
      { skill_id: 6114, level: 1 },
      { skill_id: 6115, level: 1 },
    ],
  };
  /**
   * result 应保留真实普通技能等级，合并联结技能并隐藏其等级。
   */
  const result = selectHeroSkills(row, urSkills, new Map(), {});
  assert.ok(result);
  assert.equal(result.length, 2);
  assert.equal(result[0].detail?.name, '劲羽');
  assert.equal(result[0].level, 3);
  assert.equal(result[1].name, '羽影相合');
  assert.equal(result[1].level, null);
  assert.equal(result[1].link, true);
});

test('UR 妖刀姬未读取联结技能编号时仍展示参考资料', () => {
  /**
   * row 模拟游戏只返回三个可升级技能的情况。
   */
  const row = {
    heroId: 593,
    rarity: 'UR',
    awake: 1,
    count: 1,
    skills: [
      { skill_id: 5931, level: 1 },
      { skill_id: 5932, level: 1 },
      { skill_id: 5933, level: 1 },
    ],
  };
  /**
   * link 是附加的联结资料，并非游戏返回的技能编号或等级。
   */
  const link = selectHeroSkills(row, new Map(), new Map(), {})?.at(-1);
  assert.ok(link);
  assert.equal(link.name, '追猎新章');
  assert.equal(link.level, null);
  assert.match(link.targets ?? '', /赤影妖刀姬/);
});

test('SP 技能的单一资料版本不因觉醒标记不同而丢失', () => {
  /**
   * spSkills 为参考资料只有一个觉醒版本的 SP 技能。
   */
  const spSkills = new Map([['607', [{ id: '6071', awakened: false, name: '唤羽' }]]]);
  /**
   * row 模拟游戏返回的账号觉醒标记与参考资料不同。
   */
  const row = {
    heroId: 607,
    rarity: 'SP',
    awake: 1,
    count: 1,
    skills: [{ skill_id: 6071, level: 5 }],
  };
  assert.equal(selectHeroSkills(row, spSkills, new Map(), {})?.[0].detail?.name, '唤羽');
});
