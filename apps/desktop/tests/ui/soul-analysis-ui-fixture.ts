/** @file 「御魂分析」页面 UI 集成测试用的精简账号快照与模拟状态构造器。 */
import { vi } from 'vitest';
import type { AccountReadState } from '../../src/features/account-read/overview';
import type { AccountSnapshot, SoulRecord } from '../../src/shared/types/account-types';

/** 构造带真实强化事件记录的六星御魂样本。 */
function soul(
  uid: string,
  suitId: number,
  position: number,
  mainAttr: string,
  mainVal: number,
  sub: Record<string, number>,
  rolls: [string, number][],
  level = 15,
  singleAttr: number | null = null,
): SoulRecord {
  return {
    uid,
    equipId: (10 + position) * 10000 + 6,
    suitId,
    strongLevel: level,
    baseAttrs: { [mainAttr]: mainVal },
    randomAttrs: sub,
    randomAttrRolls: rolls,
    singleAttr,
  };
}

/** 生成 9 条全中指定副属性的真实事件数组。 */
function fullRolls(key: string, total: number): [string, number][] {
  const step = total / 6;
  return [
    [key, step],
    ['attackAdditionRate', 0.03],
    ['critRateAdditionVal', 0.03],
    ['critPowerAdditionVal', 0.04],
    [key, step],
    [key, step],
    [key, step],
    [key, step],
    [key, step],
  ];
}

/** 构造覆盖一速、狂骨输出、鬼灵歌伎首领、传家宝与 0 级高潜胚子的紧凑测试快照。 */
export function makeAnalysisTestSnapshot(): AccountSnapshot {
  const souls: SoulRecord[] = [];
  const mains: Record<number, [string, number]> = {
    1: ['attackAdditionVal', 486],
    2: ['attackAdditionRate', 0.55],
    3: ['defenseAdditionVal', 104],
    4: ['attackAdditionRate', 0.55],
    5: ['maxHpAdditionVal', 2052],
    6: ['critPowerAdditionVal', 0.89],
  };
  for (let pos = 1; pos <= 6; pos++) {
    const [mKey, mVal] = mains[pos];
    souls.push(
      soul(
        `zc-spd-${pos}`,
        300010,
        pos,
        pos === 2 ? 'speedAdditionVal' : mKey,
        pos === 2 ? 57 : mVal,
        {
          speedAdditionVal: pos === 3 ? 2.7 : 17.2,
          attackAdditionRate: pos === 3 ? 0.16 : 0.03,
          critRateAdditionVal: 0.03,
          critPowerAdditionVal: 0.04,
        },
        pos === 3
          ? [
              ['speedAdditionVal', 2.7],
              ['attackAdditionRate', 0.03],
              ['critRateAdditionVal', 0.03],
              ['critPowerAdditionVal', 0.04],
              ['attackAdditionRate', 0.03],
              ['attackAdditionRate', 0.03],
              ['attackAdditionRate', 0.03],
              ['attackAdditionRate', 0.02],
              ['attackAdditionRate', 0.02],
            ]
          : fullRolls('speedAdditionVal', 17.2),
      ),
    );
    souls.push(
      soul(
        `kg-dps-${pos}`,
        300048,
        pos,
        mKey,
        mVal,
        {
          critRateAdditionVal: 0.16,
          critPowerAdditionVal: 0.16,
          attackAdditionRate: 0.03,
          speedAdditionVal: 8.5,
        },
        fullRolls('critPowerAdditionVal', 0.16),
      ),
    );
    souls.push(
      soul(
        `gj-boss-${pos}`,
        300077,
        pos,
        mKey,
        mVal,
        {
          critRateAdditionVal: 0.14,
          critPowerAdditionVal: 0.16,
          attackAdditionRate: 0.03,
          speedAdditionVal: 8.0,
        },
        fullRolls('critPowerAdditionVal', 0.16),
        15,
        1,
      ),
    );
  }
  const tailSub = (spd: number) => ({
    speedAdditionVal: spd,
    attackAdditionRate: 0.03,
    critRateAdditionVal: 0.03,
    critPowerAdditionVal: 0.04,
  });
  souls.push(
    soul(
      'hl-hit-4',
      300019,
      4,
      'debuffEnhance',
      0.55,
      tailSub(16.645),
      fullRolls('speedAdditionVal', 16.645),
    ),
    soul(
      'fhx-res-4',
      300039,
      4,
      'debuffResist',
      0.55,
      tailSub(16.312),
      fullRolls('speedAdditionVal', 16.312),
    ),
    soul(
      'embryo-zc-3',
      300010,
      3,
      'defenseAdditionVal',
      14,
      tailSub(2.9),
      [
        ['speedAdditionVal', 2.9],
        ['critRateAdditionVal', 0.03],
        ['attackAdditionRate', 0.03],
        ['critPowerAdditionVal', 0.04],
      ],
      0,
    ),
  );
  return {
    name: '晴明测试号',
    level: 60,
    server_id: 10001,
    short_id: 888888,
    captured_at: '2026-11-28T12:00:00Z',
    souls,
  };
}

/** 构造可供 `SoulAnalysisPage` 消费的最小模拟 `AccountReadState`。 */
export function makeMockAccountState(snapshot: AccountSnapshot | null): {
  account: AccountReadState;
  spies: {
    selectTab: ReturnType<typeof vi.fn>;
    setSoulSuit: ReturnType<typeof vi.fn>;
    setPosition: ReturnType<typeof vi.fn>;
    setSoulLevel: ReturnType<typeof vi.fn>;
  };
} {
  const selectTab = vi.fn();
  const setSoulSuit = vi.fn();
  const setPosition = vi.fn();
  const setSoulLevel = vi.fn();
  const account = {
    data: snapshot,
    historyView: false,
    activePid: snapshot ? 1001 : null,
    snapshots: snapshot ? { 1001: snapshot } : {},
    selectTab,
    setSoulSuit,
    setPosition,
    setSoulLevel,
  } as unknown as AccountReadState;
  return { account, spies: { selectTab, setSoulSuit, setPosition, setSoulLevel } };
}
