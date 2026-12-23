/** @file 验证旧快照提示只检查当前配方中可能使用的御魂。 */
import { expect, it } from 'vitest';
import { emptyBonus } from '../src/features/soul-calculator/model/panel';
import type { SearchOptions } from '../src/features/soul-calculator/model/search';
import { countMissingSoulData } from '../src/features/soul-calculator/model/soul-data-check';
import type { SoulRecord } from '../src/shared/types/account-types';

/** 一个缺少固有属性的二号位首领御魂。 */
const missing: SoulRecord = {
  uid: 'old',
  suitId: 300052,
  equipId: 120006,
  strongLevel: 15,
  baseAttrs: { attackAdditionRate: 0.55 },
  randomAttrs: {},
};
/** 仅使用满级二号位攻击主属性，并指定四加二套装。 */
const options: SearchOptions = {
  base: {
    attack: 1000,
    hp: 10000,
    defense: 400,
    speed: 100,
    crit: 0.1,
    critDamage: 1.5,
    effectHit: 0,
    effectResist: 0,
  },
  extra: emptyBonus,
  metric: 'damage',
  sets: [
    { id: '300030', count: 4 },
    { id: '300052', count: 2 },
  ],
  constraints: [],
  mainAttrs: { 2: ['attackAdditionRate'] },
  maxLevel: true,
  limit: 1000000,
};

it('只计入当前套装、强化等级及主属性允许的缺失御魂', () => {
  const candidates: SoulRecord[] = [
    missing,
    { ...missing, uid: 'valid', singleAttr: 4 },
    { ...missing, uid: 'other', suitId: 300050 },
    { ...missing, uid: 'level', strongLevel: 0 },
    { ...missing, uid: 'main', baseAttrs: { speedAdditionVal: 57 } },
  ];
  expect(countMissingSoulData(candidates, options)).toBe(1);
  expect(countMissingSoulData(candidates, { ...options, sets: [] })).toBe(2);
});
