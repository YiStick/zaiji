/** @file 验证阵容配置到御魂计算器的交接协议解码、游戏枚举映射与浏览器存储通道。 */
import { describe, expect, it } from 'vitest';
import {
  clearLineupHandoff,
  consumeLineupHandoff,
  decodeLineupHandoff,
  gameMetricIdToMetric,
  gameTwoPieceEnumToDirection,
  handoffToTeamSearchRequest,
  publishLineupHandoff,
  readLineupHandoff,
} from '../src/features/soul-calculator/handoff';
import type { LineupHandoffPayload } from '../src/features/soul-calculator/handoff';
import type { PanelStats } from '../src/features/soul-calculator/model/panel';

const standardBase: PanelStats = {
  attack: 3200,
  hp: 11500,
  defense: 420,
  speed: 110,
  crit: 0.1,
  critDamage: 1.5,
  effectHit: 0,
  effectResist: 0,
};

/** 构造内存 sessionStorage 替身。@returns Storage 兼容对象。 */
function memoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  };
}

describe('阵容配置到御魂计算器交接协议', () => {
  it('严格校验交接载荷、映射游戏 1~12 指标与两件套枚举并转为整队搜索请求', () => {
    expect(Object.keys(gameMetricIdToMetric)).toHaveLength(12);
    expect(gameTwoPieceEnumToDirection[1]).toBe('暴击套');
    expect(decodeLineupHandoff({ version: 2, members: [] })).toBeNull();
    const payload: LineupHandoffPayload = {
      version: 1,
      createdAt: '2026-11-30T12:00:00.000Z',
      source: 'lineup-configurations',
      mode: 'team',
      lineupTitle: '魂王 18s 速刷',
      variantName: '高配',
      members: [
        {
          id: 'slot-1',
          heroId: '383',
          heroName: '神堕八岐大蛇',
          star: 6,
          level: 40,
          awake: 'awake',
          metric: 'damage',
          sets: [{ id: '300030', count: 4 }],
          setGroups: [{ direction: '首领御魂', count: 2 }],
          mainAttrs: {},
          constraints: [{ metric: 'crit', min: 1, max: null }],
          extra: { attack: 800, critDamage: 0.4 },
          damageBonusMode: 'with-set-bonus',
        },
        {
          id: 'slot-2',
          heroId: '356',
          heroName: '千姬',
          star: 6,
          level: 40,
          awake: 'awake',
          metric: 'speed',
          sets: [{ id: '300076', count: 4 }],
          mainAttrs: {},
          constraints: [{ metric: 'speed', min: 130, max: null }],
        },
      ],
      relations: [
        { left: 'slot-2', leftStat: 'speed', right: 'slot-1', rightStat: 'speed', operator: 'gt' },
      ],
    };
    const decoded = decodeLineupHandoff(payload)!;
    const request = handoffToTeamSearchRequest(decoded, 'snap-handoff', () => standardBase);
    expect(request.members[0].options.extra.attack).toBe(800);
    expect(request.members[0].options.setGroups).toEqual([{ direction: '首领御魂', count: 2 }]);
    expect(request.relations).toHaveLength(1);
    const prevStorage = globalThis.sessionStorage;
    Object.defineProperty(globalThis, 'sessionStorage', {
      configurable: true,
      value: memoryStorage(),
    });
    try {
      expect(publishLineupHandoff(payload)).toBe(true);
      expect(readLineupHandoff()?.lineupTitle).toBe('魂王 18s 速刷');
      expect(consumeLineupHandoff()?.members).toHaveLength(2);
      expect(readLineupHandoff()).toBeNull();
      clearLineupHandoff();
    } finally {
      Object.defineProperty(globalThis, 'sessionStorage', {
        configurable: true,
        value: prevStorage,
      });
    }
  });
});
