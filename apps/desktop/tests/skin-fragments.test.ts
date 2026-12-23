import { describe, expect, it } from 'vitest';
import { isSkinFragment } from '../src/features/account-read/model/skin-fragments';
import { isHeldTimedResource } from '../src/features/account-read/model/timed-resources';

describe('皮肤碎片识别', () => {
  it('识别皮肤名称对应的碎片，不把其他碎片归入皮肤', () => {
    const skin = { id: 1440212, name: '焰火之夜(碎片)', amount: 24 };
    expect(isSkinFragment(skin)).toBe(true);
    expect(isSkinFragment({ id: 903461, name: '绘卷碎片·小', amount: 1 })).toBe(false);
    expect(isHeldTimedResource({ ...skin, isLimited: true })).toBe(false);
  });
});
