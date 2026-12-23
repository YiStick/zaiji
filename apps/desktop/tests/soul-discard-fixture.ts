/** @file 满级清理的匿名库存，保留真实读取结构，不包含任何玩家数据。 */
import type { AccountSnapshot, SoulRecord } from '../src/shared/types/account-types';

/** 创建同一比较组的完整普通御魂。@param index 控制实际数值与身份。@returns 满级实例。 */
export function discardSoul(index = 0): SoulRecord {
  return {
    uid: `piece-${index}`,
    equipId: 110006,
    suitId: 300030,
    strongLevel: 15,
    lock: false,
    inHero: false,
    love: false,
    garbage: false,
    inPlan: false,
    baseAttrs: { attackAdditionVal: 486 },
    randomAttrs: {
      speedAdditionVal: 1.5 + index / 10,
      defenseAdditionVal: 12 + index,
      maxHpAdditionVal: 150 + index * 5,
      critPowerAdditionVal: 0.08 + index / 1000,
    },
    randomAttrRolls: [
      ['speedAdditionVal', 1],
      ['defenseAdditionVal', 1],
      ['maxHpAdditionVal', 1],
      ['critPowerAdditionVal', 1],
      ['defenseAdditionVal', 1],
      ['defenseAdditionVal', 1],
      ['maxHpAdditionVal', 1],
      ['critPowerAdditionVal', 1],
      ['maxHpAdditionVal', 1],
    ],
  };
}

/** 六件同类御魂中四件低位候选、两件精确属性前二。@returns 可做整批数量检验的快照。 */
export function discardSnapshot(): AccountSnapshot {
  return {
    name: '匿名角色',
    short_id: 'test-role',
    server_id: '1',
    captured_at: '2026-11-07T08:00:00Z',
    souls: Array.from({ length: 6 }, (_, index) => discardSoul(index)),
    team_presets: { groups: [], teams: [], equipmentError: null },
  };
}
