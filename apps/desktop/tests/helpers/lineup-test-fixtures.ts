/**
 * @file 提供阵容配置单元测试共用的内存 Storage 替身与账号快照夹具。
 */
import type { AccountSnapshot } from '../../src/shared/types/account-types';

/** 构造内存 Web Storage 替身，供 Node 测试环境模拟 localStorage 与 sessionStorage。 */
export function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => [...map.keys()][index] ?? null,
    removeItem: (key: string) => {
      map.delete(key);
    },
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

/** 构造测试用账号快照，包含阴阳师、式神、4+2 御魂与契灵库存。 */
export function createTestAccountSnapshot(): AccountSnapshot {
  const soul = (
    uid: string,
    equipId: number,
    suitId: number,
    baseAttrs: Record<string, number>,
  ) => ({
    uid,
    equipId,
    suitId,
    baseAttrs,
    randomAttrs: { speedAdditionVal: 6, critRateAdditionVal: 0.15 },
  });
  return {
    name: '晴明之崽',
    heroes: [
      {
        heroId: 10,
        heroUid: 'role-10',
        star: 2,
        level: 60,
        selectedSkillIds: [1008, 1005],
        skills: [
          { skill_id: 1008, level: 5 },
          { skill_id: 1005, level: 5 },
        ],
      },
      {
        heroId: 591,
        heroUid: 'h-591',
        star: 6,
        level: 40,
        awake: 1,
        skills: [{ level: 5 }, { level: 5 }, { level: 5 }],
      },
      {
        heroId: 579,
        heroUid: 'h-579',
        star: 5,
        level: 35,
        awake: 1,
        skills: [{ level: 5 }, { level: 3 }, { level: 5 }],
      },
    ],
    souls: [
      soul('s1', 110006, 300086, { attackAdditionVal: 486 }),
      soul('s2', 120006, 300086, { attackAdditionRate: 0.55 }),
      soul('s3', 130006, 300086, { defenseAdditionVal: 104 }),
      soul('s4', 140006, 300086, { attackAdditionRate: 0.55 }),
      soul('s5', 150006, 300077, { maxHpAdditionVal: 2052 }),
      soul('s6', 160006, 300077, { critPowerAdditionVal: 0.89 }),
    ],
    hunlings: [{ uid: 'hl-1', id: 100, lv: 40, star: 5, shiny: false, marks: [8, 5] }],
  };
}
