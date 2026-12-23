/** @file 验证两级偏好的本地读写与旧版 priority/recycleOther 存储格式迁移。 */
import { afterEach, expect, it, vi } from 'vitest';
import {
  DEFAULT_SYNTHESIS_PREFERENCES,
  parseSynthesisPreferences,
} from '../src/features/realm-card-synthesis/model/synthesis-preferences';
import {
  loadSynthesisPreferences,
  saveSynthesisPreferences,
} from '../src/features/realm-card-synthesis/services/synthesis-preference-storage';

/** 构造内存型 localStorage 替身，避免依赖浏览器环境。@returns 满足存储读写的最小实现。 */
function createMemoryStorage() {
  /** store 保存按角色键隔离的字符串记录。 */
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    clear: () => store.clear(),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it('平滑迁移旧版 priority 与 recycleOther 偏好，并拒绝损坏结构', () => {
  expect(
    parseSynthesisPreferences({ target: 'taiko', priority: 'six', recycleOther: false }),
  ).toEqual({
    target: 'taiko',
    strategy: 'six-star',
    keepOther: true,
  });
  expect(
    parseSynthesisPreferences({ target: 'fish', priority: 'five', recycleOther: true }),
  ).toEqual({
    target: 'fish',
    strategy: 'quantity',
    keepOther: false,
  });
  expect(
    parseSynthesisPreferences({ target: 'fish', priority: 'quantity', recycleOther: false }),
  ).toEqual({
    target: 'fish',
    strategy: 'quantity',
    keepOther: true,
  });
  expect(
    parseSynthesisPreferences({ target: 'unknown', strategy: 'quantity', keepOther: true }),
  ).toBeNull();
  expect(parseSynthesisPreferences('invalid')).toBeNull();
});

it('按角色读写新偏好并在旧记录或损坏 JSON 下安全回退', () => {
  /** storage 模拟独立角色的本地持久化容器。 */
  const storage = createMemoryStorage();
  vi.stubGlobal('localStorage', storage);
  const roleA = '1:1001';
  const roleB = '1:1002';

  /** 旧版本地数据读取后自动转换为两级偏好。 */
  storage.setItem(
    `yys-helper.realm-card-synthesis.preferences.v1.${roleA}`,
    JSON.stringify({ target: 'fish', priority: 'six', recycleOther: true }),
  );
  expect(loadSynthesisPreferences(roleA)).toEqual({
    target: 'fish',
    strategy: 'six-star',
    keepOther: false,
  });

  /** 保存新偏好后能按角色精准读回，不影响其他角色。 */
  const saved = { target: 'taiko', strategy: 'six-star', keepOther: true } as const;
  saveSynthesisPreferences(roleB, saved);
  expect(loadSynthesisPreferences(roleB)).toEqual(saved);
  expect(loadSynthesisPreferences(null)).toEqual(DEFAULT_SYNTHESIS_PREFERENCES);

  /** 损坏文本回退默认偏好，不抛出异常。 */
  storage.setItem(`yys-helper.realm-card-synthesis.preferences.v1.${roleA}`, '{broken');
  expect(loadSynthesisPreferences(roleA)).toEqual(DEFAULT_SYNTHESIS_PREFERENCES);
});
