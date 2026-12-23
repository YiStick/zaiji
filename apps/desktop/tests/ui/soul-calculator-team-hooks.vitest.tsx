/** @file 覆盖御魂计算器搜索线程 Hook useSoulSearch 与式神裸面板 Hook useHeroPanel。 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useHeroPanel } from '../../src/features/soul-calculator/hooks/useHeroPanel';
import { useSoulSearch } from '../../src/features/soul-calculator/hooks/useSoulSearch';
import { blankPanel } from '../../src/features/soul-calculator/model/config';
import { emptyBonus } from '../../src/features/soul-calculator/model/panel';
import type {
  SearchWorkerRequest,
  SearchWorkerResponse,
} from '../../src/features/soul-calculator/model/worker-protocol';

/** 可控伪 Worker，用于驱动单人与整队搜索进度、完成、报错与异常构造分支。 */
class ControlledSearchWorker {
  static instances: ControlledSearchWorker[] = [];
  static shouldThrow = false;
  onmessage: ((event: MessageEvent<SearchWorkerResponse>) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  posted: SearchWorkerRequest[] = [];
  terminated = false;

  constructor() {
    if (ControlledSearchWorker.shouldThrow) throw new Error('worker blocked');
    ControlledSearchWorker.instances.push(this);
  }
  postMessage(msg: SearchWorkerRequest) {
    this.posted.push(msg);
  }
  terminate() {
    this.terminated = true;
  }
  emit(data: SearchWorkerResponse) {
    this.onmessage?.({ data } as MessageEvent<SearchWorkerResponse>);
  }
  fail() {
    this.onerror?.(new Event('error'));
  }
}

afterEach(() => {
  ControlledSearchWorker.instances = [];
  ControlledSearchWorker.shouldThrow = false;
  vi.unstubAllGlobals();
});

describe('useSoulSearch 与 useHeroPanel', () => {
  it('useSoulSearch 覆盖单人与整队搜索的进度、完成、onerror、构造抛错与卸载清理', () => {
    vi.stubGlobal('Worker', ControlledSearchWorker);
    const { result, unmount } = renderHook(() => useSoulSearch());
    const onSingle = vi.fn();
    const opts = {
      base: blankPanel,
      extra: emptyBonus,
      metric: 'damage' as const,
      constraints: [],
      sets: [],
      mainAttrs: {},
      maxLevel: true,
      limit: 100,
    };

    act(() => result.current.start([], opts, onSingle));
    const w1 = ControlledSearchWorker.instances[0];
    act(() => w1.emit({ type: 'progress', visited: 10, checked: 5 }));
    expect(result.current.progress).toEqual({ type: 'progress', visited: 10, checked: 5 });
    act(() =>
      w1.emit({
        type: 'result',
        outcome: { result: null, checked: 5, truncated: false, incomplete: 0 },
      }),
    );
    expect(onSingle).toHaveBeenCalledTimes(1);
    expect(result.current.busy).toBe(false);

    act(() => result.current.start([], opts, onSingle));
    act(() => ControlledSearchWorker.instances[1].fail());
    expect(result.current.error).toContain('计算线程发生错误');

    ControlledSearchWorker.shouldThrow = true;
    act(() => result.current.start([], opts, onSingle));
    expect(result.current.error).toContain('无法启动计算线程');

    ControlledSearchWorker.shouldThrow = false;
    const onTeam = vi.fn();
    const teamReq = { snapshotId: 's1', members: [{ id: 'm1', name: '修', options: opts }] };
    act(() => result.current.startTeam([], teamReq, onTeam));
    const tw1 = ControlledSearchWorker.instances[2];
    act(() =>
      tw1.emit({
        type: 'team-progress',
        progress: {
          phase: 'candidates',
          memberIndex: 0,
          totalMembers: 1,
          memberName: '修',
          visited: 3,
          checked: 2,
        },
      }),
    );
    expect(result.current.teamProgress?.memberName).toBe('修');
    act(() =>
      tw1.emit({
        type: 'team-result',
        outcome: {
          allocation: {
            status: 'no-solution-in-pools',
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
    expect(onTeam).toHaveBeenCalledTimes(1);

    act(() => result.current.startTeam([], teamReq, onTeam));
    act(() => ControlledSearchWorker.instances[3].fail());
    expect(result.current.teamError).toContain('整队计算线程发生错误');

    ControlledSearchWorker.shouldThrow = true;
    act(() => result.current.startTeam([], teamReq, onTeam));
    expect(result.current.teamError).toContain('无法启动整队计算线程');
    unmount();
  });

  it('useHeroPanel 覆盖手动覆盖面板与外部交接自定义面板注入', () => {
    const { result } = renderHook(() => useHeroPanel(null));
    const custom = { ...blankPanel, attack: 3500, speed: 120, crit: 0.1, critDamage: 1.5 };
    act(() => result.current.edit(custom));
    expect(result.current.edited).toBe(true);
    expect(result.current.base.attack).toBe(3500);

    act(() =>
      result.current.applyExternal(
        { name: '阿修罗', star: 6, level: 40, awake: 'awake' },
        { ...custom, attack: 3600 },
      ),
    );
    expect(result.current.base.attack).toBe(3600);
    expect(result.current.edited).toBe(true);
  });
});
