/** @file 覆盖整队联合配装状态 Hook useTeamCalculator 的增删排序、关系、导入与求解分支。 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AccountReadState } from '../../src/features/account-read/overview';
import { useTeamCalculator } from '../../src/features/soul-calculator/hooks/useTeamCalculator';
import type {
  SearchWorkerRequest,
  SearchWorkerResponse,
} from '../../src/features/soul-calculator/model/worker-protocol';

/** 可控伪整队 Worker。 */
class TeamMockWorker {
  static last: TeamMockWorker | null = null;
  onmessage: ((event: MessageEvent<SearchWorkerResponse>) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  posted: SearchWorkerRequest[] = [];
  constructor() {
    TeamMockWorker.last = this;
  }
  postMessage(msg: SearchWorkerRequest) {
    this.posted.push(msg);
  }
  terminate() {
    /* 清理占位 */
  }
  emit(data: SearchWorkerResponse) {
    this.onmessage?.({ data } as MessageEvent<SearchWorkerResponse>);
  }
}

afterEach(() => {
  TeamMockWorker.last = null;
  vi.unstubAllGlobals();
});

describe('useTeamCalculator 整队工作台状态管理', () => {
  it('覆盖无御魂拦截、成员增删排序、关系编辑、交接导入、重置与求解回调', () => {
    vi.stubGlobal('Worker', TeamMockWorker);
    const emptyAcc = { data: null } as unknown as AccountReadState;
    const { result, rerender } = renderHook(
      (props: { account: AccountReadState }) => useTeamCalculator(props.account),
      { initialProps: { account: emptyAcc } },
    );

    act(() => result.current.calculateTeam());
    expect(result.current.error).toContain('未读取御魂');

    const firstId = result.current.members[0].id;
    act(() => result.current.updateMember(firstId, { heroName: '天照' }));
    expect(result.current.members[0].heroName).toBe('天照');
    act(() => result.current.updateMember(firstId, { maxLevel: false }));
    act(() => result.current.addMember());
    const secondId = result.current.members[1].id;
    act(() => result.current.moveMember(secondId, -1));
    expect(result.current.members[0].id).toBe(secondId);
    act(() => result.current.moveMember(secondId, -1));
    act(() => result.current.addRelation());
    act(() => result.current.updateRelation(0, { ...result.current.relations[0], offset: 2 }));
    act(() => result.current.removeRelation(0));
    act(() => result.current.generateSpeedChain());
    act(() => result.current.removeMember(secondId));

    act(() =>
      result.current.importFromHandoff({
        version: 1,
        createdAt: '2026-11-30T00:00:00Z',
        source: 'lineup-configurations',
        mode: 'team',
        lineupTitle: '挖土双修',
        relations: [],
        excludedUids: ['ex-1'],
        members: [
          {
            id: 'h1',
            heroName: '阿修罗',
            star: 6,
            level: 40,
            awake: 'awake',
            metric: 'damage',
            sets: [],
            setGroups: [],
            mainAttrs: {},
            constraints: [],
            maxLevel: true,
            sixStarOnly: true,
            unequippedOnly: false,
            excludeInPlan: false,
            damageBonusMode: 'panel',
          },
        ],
      }),
    );
    expect(result.current.lineupTitle).toBe('挖土双修');

    const readyAcc = {
      data: { name: '测试', captured_at: '2026-11-30T00:00:00Z', souls: [] },
    } as unknown as AccountReadState;
    rerender({ account: readyAcc });
    act(() => result.current.setExcludePresets(true));
    act(() => result.current.calculateTeam());
    expect(TeamMockWorker.last).not.toBeNull();
    act(() =>
      TeamMockWorker.last!.emit({
        type: 'team-result',
        outcome: {
          allocation: {
            status: 'optimal-in-pools',
            scope: 'candidate-pools',
            selected: [],
            visited: 2,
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
    expect(result.current.outcome?.allocation.status).toBe('optimal-in-pools');
    act(() => result.current.resetTeam());
    expect(result.current.outcome).toBeNull();
  });
});
