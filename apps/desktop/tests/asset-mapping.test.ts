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
 * 式神碎片先按品级排序（UR -> SP -> SSR -> SR -> R -> N -> 呱 -> 素材 -> 未知），同品级按数量降序。
 */
test('式神碎片按品级顺序排列，同品级按数量降序', () => {
  const records = [
    { id: 101, amount: 2000 },
    { id: 102, amount: 500 },
    { id: 103, amount: 10 },
    { id: 104, amount: 30 },
    { id: 105, amount: 80 },
    { id: 106, amount: 25 },
  ];
  const definitions = [
    { heroId: 413, shardId: 101, bookId: 201, required: 50 },
    { heroId: 200, shardId: 102, bookId: 202, required: 40 },
    { heroId: 611, shardId: 103, bookId: 203, required: 50 },
    { heroId: 602, shardId: 104, bookId: 204, required: 60 },
    { heroId: 330, shardId: 105, bookId: 205, required: 50 },
    { heroId: 331, shardId: 106, bookId: 206, required: 50 },
  ];
  const heroes = {
    413: { name: '大吉达摩', rarity: '素材' },
    200: { name: '桃花妖', rarity: 'SR' },
    611: { name: '大天狗·高天铁羽', rarity: 'UR' },
    602: { name: '天火命铃彦姬', rarity: 'SP' },
    330: { name: '不知火', rarity: 'SSR' },
    331: { name: '八岐大蛇', rarity: 'SSR' },
  };
  const rows = buildFragments(records, definitions, heroes);
  assert.deepEqual(
    rows?.map((row) => `${row.rarity}:${row.name}`),
    [
      'UR:大天狗·高天铁羽',
      'SP:天火命铃彦姬',
      'SSR:不知火',
      'SSR:八岐大蛇',
      'SR:桃花妖',
      '素材:大吉达摩',
    ],
  );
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
