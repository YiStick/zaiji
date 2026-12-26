/** @file 批次 9 回归单测（三）：组队 Worker 切号/重置/导入即时终止、非满星面板异步水合、StrictMode 自定义面板幂等与缓存深层校验。 */
import { StrictMode, type ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AccountReadState } from '../../src/features/account-read/overview';
import { useHeroPanel } from '../../src/features/soul-calculator/hooks/useHeroPanel';
import { useTeamCalculator } from '../../src/features/soul-calculator/hooks/useTeamCalculator';
import { decodeLineupHandoff } from '../../src/features/soul-calculator/model/lineup-handoff';
import { decodeCachedTeamCalculation } from '../../src/features/soul-calculator/model/team-result-cache';
import type { SearchWorkerResponse } from '../../src/features/soul-calculator/model/worker-protocol';

class ControlledTeamWorker {
  static instances: ControlledTeamWorker[] = [];
  onmessage: ((event: MessageEvent<SearchWorkerResponse>) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  terminated = false;
  constructor() {
    ControlledTeamWorker.instances.push(this);
  }
  postMessage(): void {}
  terminate(): void {
    this.terminated = true;
  }
  emit(data: SearchWorkerResponse): void {
    this.onmessage?.({ data } as MessageEvent<SearchWorkerResponse>);
  }
}

describe('批次 9 御魂计算器领域（H-16 / M-36 / L-14 / L-16）回归验证', () => {
  afterEach(() => {
    ControlledTeamWorker.instances = [];
    localStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('H-16 & M-36: 切号即时终止整队 Worker 并丢弃旧结果，拦截缺固有属性，异步水合 2★ 未觉醒真实裸面板', async () => {
    vi.stubGlobal('Worker', ControlledTeamWorker);
    const accA = { data: { name: '甲', souls: [] } } as unknown as AccountReadState;
    const accB = { data: { name: '乙', souls: [] } } as unknown as AccountReadState;
    const { result, rerender } = renderHook(
      (props: { account: AccountReadState }) => useTeamCalculator(props.account),
      { initialProps: { account: accA } },
    );

    act(() => result.current.calculateTeam());
    const firstWorker = ControlledTeamWorker.instances[0];
    expect(firstWorker.terminated).toBe(false);
    rerender({ account: accB });
    expect(firstWorker.terminated).toBe(true);
    act(() =>
      firstWorker.emit({
        type: 'team-result',
        outcome: {
          allocation: {
            status: 'optimal-in-pools',
            scope: 'candidate-pools',
            selected: [],
            visited: 1,
            truncated: false,
            reasons: [],
            rejected: 0,
            limitedPools: 0,
            unboundedTasks: [],
          },
          memberSummaries: [],
          usedResidualExpansion: false,
        },
      }),
    );
    expect(result.current.outcome).toBeNull();

    act(() =>
      result.current.importFromHandoff({
        version: 1,
        createdAt: '2026-12-26T00:00:00Z',
        source: 'lineup-configurations',
        mode: 'team',
        lineupTitle: '献祭流二星座敷',
        relations: [],
        members: [
          {
            id: 'm-zashiki',
            heroName: '座敷童子',
            star: 2,
            level: 1,
            awake: 'unawakened',
            metric: 'hp',
            sets: [],
            mainAttrs: {},
            constraints: [],
          },
        ],
      }),
    );
    expect(result.current.panelLoading).toBe(true);
    const beforeAttack = result.current.members[0].base.attack;
    await waitFor(() => expect(result.current.panelLoading).toBe(false));
    expect(result.current.members[0].base.attack).toBeLessThan(beforeAttack);

    const badSoul = {
      uid: 'b1',
      suitId: 300052,
      equipId: 110006,
      strongLevel: 15,
      baseAttrs: { attackAdditionVal: 486 },
      randomAttrs: {},
    };
    rerender({
      account: { data: { name: '缺固有', souls: [badSoul] } } as unknown as AccountReadState,
    });
    act(() => result.current.calculateTeam());
    expect(result.current.needsRead).toBe(true);
    expect(result.current.error).toContain('缺少固有属性');
  });

  it('L-14 & L-16: StrictMode 双挂载下导入自定义裸面板不丢失，交接关系与整队缓存深层过滤畸形字段', () => {
    const wrapper = ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode>;
    const customBase = {
      attack: 4321,
      hp: 15000,
      defense: 500,
      speed: 121,
      crit: 0.15,
      critDamage: 1.6,
      effectHit: 0,
      effectResist: 0,
    };
    const { result } = renderHook(() => useHeroPanel(null), { wrapper });
    act(() =>
      result.current.applyExternal(
        { name: '须佐之男', star: 6, level: 40, awake: 'awake' },
        customBase,
      ),
    );
    expect([result.current.base.attack, result.current.edited]).toEqual([4321, true]);
    act(() => result.current.restore());
    expect(result.current.edited).toBe(false);

    const mBase = { star: 6, level: 40, awake: 'awake', sets: [], mainAttrs: {}, constraints: [] };
    const handoff = decodeLineupHandoff({
      version: 1,
      createdAt: '2026-12-26T00:00:00Z',
      lineupTitle: '关系清洗',
      members: [
        { id: 's1', heroName: '千姬', metric: 'speed', ...mBase },
        { id: 's2', heroName: '须佐之男', metric: 'damage', ...mBase },
      ],
      relations: [
        { left: 's1', leftStat: 'speed', right: 's2', rightStat: 'speed', operator: 'gt' },
        { left: 's1', leftStat: 'attackRate', right: 's2', rightStat: 'speed', operator: 'gt' },
        { left: 'ghost', leftStat: 'speed', right: 's2', rightStat: 'speed', operator: 'gt' },
        {
          left: 's1',
          leftStat: 'speed',
          right: 's2',
          rightStat: 'speed',
          operator: 'gt',
          offset: Number.NaN,
        },
      ],
    });
    expect(handoff?.relations).toHaveLength(1);
    expect(
      decodeCachedTeamCalculation({
        version: 1,
        computedAt: 't',
        lineupTitle: '坏缓存',
        members: [],
        outcome: {
          allocation: {
            status: 'optimal-in-pools',
            visited: 1,
            selected: [
              {
                profileId: 's1',
                snapshotId: 'c',
                status: 'valid',
                score: 1,
                panel: 'bad',
                pieces: [],
                uids: [],
                reasons: [],
              },
            ],
            reasons: [],
          },
          memberSummaries: [],
          usedResidualExpansion: false,
        },
      }),
    ).toBeNull();
  });
});
