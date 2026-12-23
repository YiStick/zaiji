/** @file 验证外观按可核实的资料标签排序。 */
import { describe, expect, it } from 'vitest';
import type { AppearanceEntry } from '../../src/features/appearance/catalog';
import { appearancePriority } from '../../src/features/appearance/priority';

/** 普通皮肤作为比较基准。 */
const skin: AppearanceEntry = { id: '1', kind: 'skin', name: '测试皮肤' };

describe('外观优先级', () => {
  it('臻藏、典藏和限定依次优先；其他类型不猜测价格', () => {
    expect(appearancePriority({ ...skin, name: '测试·臻藏', tags: ['典藏收集'] })).toBeGreaterThan(
      appearancePriority({ ...skin, tags: ['典藏收集'] }),
    );
    expect(appearancePriority({ ...skin, tags: ['典藏收集'] })).toBeGreaterThan(
      appearancePriority({ ...skin, tags: ['限定'] }),
    );
    expect(appearancePriority({ ...skin, tags: ['限定'] })).toBeGreaterThan(
      appearancePriority(skin),
    );
    expect(appearancePriority({ ...skin, kind: 'frame', tags: ['限定'] })).toBe(0);
  });
});
