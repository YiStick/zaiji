/** @file 验证账号列表重构后保留读取边界、资源分类和原始御魂数据。 */
import { describe, expect, it } from 'vitest';
import { buildAccountLists } from '../src/features/account-read/model/account-lists';
import type { AccountSnapshot } from '../src/shared/types/account-types';

describe('账号分类列表', () => {
  it('区分缺失数据与空集合，不从资料推断实际持有', () => {
    /** missing 未提供分类；empty 明确记录分类已读取且为空。 */
    const missing = buildAccountLists(undefined);
    const empty = buildAccountLists({
      heroes: [],
      souls: [],
      hunlings: [],
      items: [],
      realm_cards: [],
    });
    expect(missing.heroes).toBeNull();
    expect(missing.souls).toBeUndefined();
    expect(missing.fragments).toBeNull();
    expect(empty.roles).toEqual([]);
    expect(empty.souls).toEqual([]);
    expect(empty.fragments).toEqual([]);
    expect(empty.heroes?.every((row) => row.count === 0)).toBe(true);
  });

  it('契约书随持有碎片归类，账号切换不残留上一账号的分类状态', () => {
    /** items 使用已核实的桃花妖资源编号，并保留未分类的未知资源。 */
    const items = [
      { id: 432001, amount: 3 },
      { id: 422001, amount: 1 },
      { id: 99999999, amount: 2 },
    ];
    expect(buildAccountLists({ items }).items?.map((row) => row.id)).toEqual([99999999]);
    expect(buildAccountLists({ items: items.slice(1) }).items?.map((row) => row.id)).toEqual([
      422001, 99999999,
    ]);
    expect(items[0]).toEqual({ id: 432001, amount: 3 });
  });

  it('格式化御魂但保留原始属性，未知位置与未知名称不推测', () => {
    /** snapshot 冻结顶层与御魂，防止转换意外修改读取数据。 */
    const snapshot: AccountSnapshot = Object.freeze({
      souls: [
        Object.freeze({
          uid: 'unknown',
          equipId: 180005,
          suitId: 99999999,
          baseAttrs: { speedAdditionVal: 10 },
        }),
      ],
    });
    /** row 是供表格渲染的转换结果。 */
    const row = buildAccountLists(snapshot).souls?.[0];
    expect(row?.name).toBe('未识别御魂');
    expect(row?.position).toBe('特殊/未识别');
    expect(row?.soulIcon).toBeNull();
    expect(row?.baseAttrsRaw).toBe(snapshot.souls?.[0].baseAttrs);
    expect(snapshot.souls?.[0].baseAttrs).toEqual({ speedAdditionVal: 10 });
  });
});
