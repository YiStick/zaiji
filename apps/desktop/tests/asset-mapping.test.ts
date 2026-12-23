/**
 * @file 验证碎片编号映射与结界卡实例去重、分组规则。
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { buildFragments, buildRealmCards } from '../src/features/assets/asset-mapping.ts';

/**
 * 碎片数量由账号资源提供，静态资料只负责编号和名称。
 */
test('式神碎片映射保留实际数量与未知契约书数量', () => {
  /**
   * records 是账号资源；definitions 是编号映射；heroes 是式神名称资料。
   */
  const records = [
    { id: 432171, amount: 25 },
    { id: 432001, amount: 0 },
  ];
  const definitions = [{ heroId: 217, shardId: 432171, bookId: 422171, required: 50 }];
  const heroes = { 217: { name: '大天狗', rarity: 'SSR', avatar: '/assets/shikigami/217.png' } };
  assert.deepEqual(buildFragments(records, definitions, heroes), [
    {
      id: 432171,
      name: '大天狗',
      rarity: 'SSR',
      avatar: '/assets/shikigami/217.png',
      isCollaboration: false,
      amount: 25,
      required: 50,
      books: null,
    },
  ]);
  assert.equal(buildFragments(null, definitions, heroes), null);
});

/**
 * 结界卡按类型和星级汇总，同一实例不重复统计，未知类型不丢失。
 */
test('结界卡按名称和星级汇总', () => {
  /**
   * cards 为账号实例；definitions 为类型和星级资料。
   */
  const cards = [
    { uid: 'a', itemId: 200036, duration: 25 },
    { uid: 'a', itemId: 200036, duration: 25 },
    { uid: 'b', itemId: 200036, duration: 12 },
    { uid: 'c', itemId: 200035, duration: 12 },
    { uid: 'd', itemId: 999, duration: 6 },
  ];
  const definitions = [
    { id: 200036, name: '太鼓', star: 6 },
    { id: 200035, name: '太鼓', star: 5 },
  ];
  const rows = buildRealmCards(cards, definitions);
  assert.ok(rows);
  const drum = rows.find((row) => row.name === '太鼓');
  assert.ok(drum);
  assert.equal(drum.star6, 2);
  assert.equal(drum.star5, 1);
  assert.equal(drum.total, 3);
  assert.equal(rows.find((row) => row.name === '未知结界卡（999）')?.unknownStar, 1);
  assert.equal(buildRealmCards(null, definitions), null);
});
