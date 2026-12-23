/** @file 校验当前游戏结界卡映射、素材清单及完整类型展示，未知值与实际数量保持独立。 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { buildRealmCards } from '../src/features/assets/asset-mapping';
import { realmCardCatalog } from '../src/shared/catalog/assets';
import manifest from '../src/shared/catalog/data/realm-card-icons.json';
import { realmCardIcon } from '../src/shared/catalog/realm-card-icons';

it('保留 126 个原始编号，但只有 17 个已核实类型默认列出', () => {
  expect(realmCardCatalog).toHaveLength(126);
  expect(new Set(realmCardCatalog.map((card) => card.id)).size).toBe(126);
  expect(new Set(realmCardCatalog.map((card) => card.name)).size).toBe(21);
  expect(
    new Set(
      realmCardCatalog.filter((card) => card.defaultVisible !== false).map((card) => card.name),
    ).size,
  ).toBe(17);
  expect(realmCardCatalog.find((card) => card.id === 200511)).toEqual({
    id: 200511,
    name: '食趣',
    star: 1,
  });
  expect(realmCardCatalog.find((card) => card.id === 200526)).toEqual({
    id: 200526,
    name: '蜜意珍馐',
    star: 6,
  });
});

it('已读取空背包展示全部零数量类型，未读取保持空值，原实例不修改', () => {
  expect(buildRealmCards(null, realmCardCatalog)).toBeNull();
  expect(buildRealmCards(undefined, realmCardCatalog)).toBeNull();
  /** empty 是已读取空背包，cards 是含重复、未知编号及新增类型的真实形状替身。 */
  const empty = buildRealmCards([], realmCardCatalog);
  const cards = Object.freeze([
    Object.freeze({ uid: 'a', itemId: 200526 }),
    Object.freeze({ uid: 'a', itemId: 200526 }),
    Object.freeze({ uid: 'b', itemId: 999999 }),
  ]);
  expect(empty).toHaveLength(17);
  expect(empty?.some((row) => ['太阳符咒', '夜屏风', '伞结界', '白桃林'].includes(row.name))).toBe(
    false,
  );
  expect(empty?.every((row) => row.total === 0 && row.unknownStar === 0)).toBe(true);
  /** rows 只增加未知类型自身，不丢失全部已核实类型或把重复实例多算一次。 */
  const rows = buildRealmCards([...cards], realmCardCatalog);
  expect(rows).toHaveLength(18);
  expect(rows?.find((row) => row.name === '蜜意珍馐')?.star6).toBe(1);
  expect(rows?.find((row) => row.name === '未知结界卡（999999）')?.unknownStar).toBe(1);
  expect(rows?.reduce((total, row) => total + row.total, 0)).toBe(2);
  expect(cards[0]).toEqual({ uid: 'a', itemId: 200526 });
});

it('常规展示的 17 类都有核实原图，不给未核实类型套用默认图片', () => {
  expect(new Set(manifest.cards.map((card) => card.name))).toEqual(
    new Set(
      realmCardCatalog.filter((card) => card.defaultVisible !== false).map((card) => card.name),
    ),
  );
  for (const card of manifest.cards) {
    if (!card.file) {
      expect(realmCardIcon(card.name)).toBeNull();
      continue;
    }
    /** bytes 是按清单读取的原图字节；不检查账号或游戏安装目录。 */
    const bytes = readFileSync(`public/assets/realm-cards/${card.file}`);
    expect(bytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(card.sha256);
    expect(bytes.readUInt32BE(16)).toBeGreaterThan(0);
    expect(bytes.readUInt32BE(20)).toBeGreaterThan(0);
    expect(realmCardIcon(card.name)).toBe(`/assets/realm-cards/${card.file}`);
  }
  for (const variant of manifest.tierVariants) {
    /** bytes 是结界卡中高星级分阶原图字节，逐项校验 PNG 魔数与 SHA-256。 */
    const bytes = readFileSync(`public/assets/realm-cards/${variant.file}`);
    expect(bytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(variant.sha256);
    expect(bytes.readUInt32BE(16)).toBeGreaterThan(0);
    expect(bytes.readUInt32BE(20)).toBeGreaterThan(0);
  }
  expect(
    readdirSync('public/assets/realm-cards').filter((file) => file.endsWith('.png')),
  ).toHaveLength(manifest.cards.length + manifest.tierVariants.length);
  expect(realmCardIcon('太阳符咒')).toBeNull();
  expect(realmCardIcon('夜屏风')).toBeNull();
  expect(realmCardIcon('未知结界卡（999999）')).toBeNull();
});

it('若真实读取到未核实配置类型，仍保留实际名称、星级及数量', () => {
  /** rows 模拟读取到一张配置中保留的卡，展示策略不得把真实资产过滤掉。 */
  const rows = buildRealmCards([{ uid: 'preserved', itemId: 200341 }], realmCardCatalog);
  expect(rows?.find((row) => row.name === '太阳符咒')).toMatchObject({ star1: 1, total: 1 });
  expect(rows?.reduce((total, row) => total + row.total, 0)).toBe(1);
});
