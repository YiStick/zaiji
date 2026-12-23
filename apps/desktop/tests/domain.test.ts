/**
 * @file 验证角色归类、式神汇总和御魂字段格式化的关键业务规则。
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { splitCharacters } from '../src/features/characters/characters.ts';
import { summarizeHeroes } from '../src/features/characters/hero-summary.ts';
import { formatSoulAttrs, soulPosition } from '../src/features/souls/souls.ts';

/**
 * 缺失实例仍在图鉴展示；代表实例按技能等级之和优先选择。
 */
test('式神按类型汇总并选择真实实例', () => {
  /**
   * catalog 是类型资料；heroes 是账号当前持有的实例。
   */
  const catalog = { 200: { name: '桃花妖', rarity: 'SR' }, 201: { name: '雪女', rarity: 'SR' } };
  const heroes = [
    { heroId: 200, level: 40, skills: [{ level: 2 }] },
    { heroId: 200, level: 10, skills: [{ level: 5 }] },
  ];
  /**
   * rows 是汇总后的展示列表；持有数量和展示值来自原始实例。
   */
  const rows = summarizeHeroes(heroes, catalog);
  assert.equal(rows[0].count, 2);
  assert.equal(rows[0].level, 10);
  assert.equal(rows[1].count, 0);
  assert.equal(rows[1].collected, '未收集');
});

/**
 * 阴阳师及其御灵应分别识别，不能计入式神列表。
 */
test('角色分组关联唯一御灵', () => {
  /**
   * groups 是包含晴明和神龙样本的归类结果。
   */
  const groups = splitCharacters([
    { heroId: 10, name: '晴明' },
    { heroId: 900, name: '神龙', level: 40 },
  ]);
  assert.equal(groups.onmyoji[0].spiritLevel, 40);
  assert.equal(groups.heroes.length, 0);
});

/**
 * 普通御魂位置按已验证的编号范围计算；特殊编号不猜测。
 */
test('御魂位置与百分比显示', () => {
  assert.equal(soulPosition(140006), 4);
  assert.equal(soulPosition(180005), null);
  assert.equal(formatSoulAttrs({ attackAdditionRate: 0.1 }), '攻击加成 +10%');
  assert.equal(formatSoulAttrs(null), '未读取');
});

/**
 * 先按稀有度分组，组内按上线日期倒序，同日按编号排序。
 */
test('式神先按稀有度，再按上线日期排序', () => {
  /**
   * catalog 模拟不同稀有度、同日上线和日期未知的式神。
   */
  const catalog = {
    200: { name: '旧式神', rarity: 'UR', releaseDate: '2019-01-01' },
    300: { name: '同日较小编号', rarity: 'SR', releaseDate: '2026-01-01' },
    400: { name: '同日较大编号', rarity: 'SP', releaseDate: '2026-01-01' },
    500: { name: '未知日期', rarity: 'UR' },
    600: { name: '新式神', rarity: 'UR', releaseDate: '2026-01-01' },
    700: { name: '同日 UR', rarity: 'UR', releaseDate: '2026-01-01' },
    800: { name: '未知稀有度', releaseDate: '2027-01-01' },
  };
  /**
   * rows 是图鉴汇总结果，持有数据不会影响上线时间顺序。
   */
  const rows = summarizeHeroes([{ heroId: 200, skills: [] }], catalog);
  assert.deepEqual(
    rows.map((row) => String(row.heroId)),
    ['600', '700', '200', '500', '400', '300', '800'],
  );
  assert.equal(rows[0].releaseDate, '2026-01-01');
  assert.equal(rows[3].releaseDate, null);
});
