/** @file 验证契灵实例和术印资料的展示边界。 */
import { describe, expect, it } from 'vitest';
import { buildHunlings } from '../../src/features/assets/hunlings';

describe('契灵数据', () => {
  it('保留每个实例和重复术印，并区分缺失的锁定状态', () => {
    /** rows 为两个同类型但术印与状态不同的实例。 */
    const rows = buildHunlings([
      { uid: 'a', id: 103, name: '小黑', lv: 0, star: 6, shiny: false, marks: [31, 9, 31] },
      { uid: 'b', id: 103, lv: 12, star: 6, shiny: true, lock: true, marks: [9999] },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows?.[1].marksText).toBe('术印·占卜 / 术印·伞击 / 术印·占卜');
    expect(rows?.[1].lockText).toBe('未读取');
    expect(rows?.[0].name).toBe('小黑');
    expect(rows?.[0].marksText).toBe('未知术印（9999）');
    expect(rows?.[0].lockText).toBe('已锁定');
  });
  it('绮彩满级最前，绮彩和满级各自优先，其他保持原顺序', () => {
    /** records 包含不同外观、等级和缺失字段，供验证稳定排序。 */
    const records = [
      { uid: 'ordinary', shiny: false, lv: 19 },
      { uid: 'full', shiny: false, lv: 20 },
      { uid: 'unknown', shiny: null, lv: null },
      { uid: 'shiny', shiny: true, lv: 0 },
      { uid: 'both', shiny: true, lv: 20 },
      { uid: 'full2', shiny: false, lv: 20 },
    ];
    expect(buildHunlings(records)?.map((row) => row.uid)).toEqual([
      'both',
      'shiny',
      'full',
      'full2',
      'ordinary',
      'unknown',
    ]);
    expect(records.map((row) => row.uid)).toEqual([
      'ordinary',
      'full',
      'unknown',
      'shiny',
      'both',
      'full2',
    ]);
  });
  it('旧快照没有契灵字段时不显示为空持有', () => {
    expect(buildHunlings(null)).toBeNull();
    expect(buildHunlings([])).toEqual([]);
  });
});
