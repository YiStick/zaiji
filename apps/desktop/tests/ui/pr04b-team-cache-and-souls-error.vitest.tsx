/** @file PR-04B 跨账号整队结果缓存隔离、草稿变更防张冠李戴、联动别名单人交接、御魂读取失败阻断与面板编辑清错单测。 */
import { StrictMode, type ReactNode } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AccountReadState } from '../../src/features/account-read/overview';
import { LineupShikigamiStatFields } from '../../src/features/lineup-configurations/components/LineupShikigamiStatFields';
import { createEmptyShikigamiSlot } from '../../src/features/lineup-configurations/model/lineup-constants';
import { SoulCalculatorPage } from '../../src/features/soul-calculator/SoulCalculatorPage';
import { TeamResultPanel } from '../../src/features/soul-calculator/components/TeamResultPanel';
import { useHeroPanel } from '../../src/features/soul-calculator/hooks/useHeroPanel';
import { useSoulCalculator } from '../../src/features/soul-calculator/hooks/useSoulCalculator';
import { useTeamCalculator } from '../../src/features/soul-calculator/hooks/useTeamCalculator';
import { blankPanel } from '../../src/features/soul-calculator/model/config';
import type { SearchWorkerResponse } from '../../src/features/soul-calculator/model/worker-protocol';
import { simulateColdRestart } from '../helpers/simulate-cold-restart';

class TeamSolveMockWorker {
  static last: TeamSolveMockWorker | null = null;
  onmessage: ((event: MessageEvent<SearchWorkerResponse>) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  constructor() {
    TeamSolveMockWorker.last = this;
  }
  postMessage(): void {}
  terminate(): void {}
  emit(data: SearchWorkerResponse): void {
    this.onmessage?.({ data } as MessageEvent<SearchWorkerResponse>);
  }
}

describe('PR-04B — 跨账号缓存隔离、草稿变更防张冠李戴、联动名对齐、errors.souls 拦截与面板编辑清错', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    TeamSolveMockWorker.last = null;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('[M-19 冷启动往返] 整队缓存绑定稳定 accountKey 与条件签名：空账号不误露、同号改名可恢复、改草稿隐藏实时终速、切号彻底隔离', async () => {
    vi.stubGlobal('Worker', TeamSolveMockWorker);
    const makeAcc = (short_id: string, name: string, captured_at = 't1') =>
      ({
        data: { server_id: '10001', short_id, name, captured_at, souls: [] },
      }) as unknown as AccountReadState;
    const accA = makeAcc('111', '晴明甲');
    const accARenamed = makeAcc('111', '晴明改名');
    const accB = makeAcc('222', '神乐乙', 't2');

    const { result, unmount } = renderHook(
      (props: { account: AccountReadState }) => useTeamCalculator(props.account),
      { initialProps: { account: accA } },
    );
    const slot1Id = result.current.members[0].id;
    const originalHeroName = result.current.members[0].heroName;

    act(() => {
      result.current.calculateTeam();
      const panel = { ...blankPanel, speed: 265, crit: 1, critDamage: 2.5 };
      const sel = {
        status: 'valid' as const,
        profileId: slot1Id,
        snapshotId: 't1',
        scope: 'panel' as const,
        score: 265,
        reasons: [],
        panel,
        pieces: [],
        uids: ['soul-a1'],
      };
      TeamSolveMockWorker.last!.emit({
        type: 'team-result',
        outcome: {
          allocation: {
            status: 'optimal-in-pools',
            scope: 'candidate-pools',
            visited: 12,
            truncated: false,
            reasons: [],
            rejected: 0,
            limitedPools: 0,
            unboundedTasks: [],
            selected: [sel],
          },
          memberSummaries: [],
          usedResidualExpansion: false,
        },
      });
    });
    expect([result.current.changed, result.current.liveOutcome !== null]).toEqual([false, true]);
    unmount();

    await simulateColdRestart();
    const hook2 = renderHook(
      (props: { account: AccountReadState }) => useTeamCalculator(props.account),
      { initialProps: { account: { data: null } as unknown as AccountReadState } },
    );
    expect(hook2.result.current.outcome).toBeNull();
    hook2.rerender({ account: accARenamed });
    expect([hook2.result.current.outcome !== null, hook2.result.current.changed]).toEqual([
      true,
      false,
    ]);

    act(() => hook2.result.current.updateMember(slot1Id, { heroName: '天照' }));
    expect([hook2.result.current.changed, hook2.result.current.liveOutcome]).toEqual([true, null]);
    render(
      <TeamResultPanel
        lineupTitle={hook2.result.current.cachedLineupTitle}
        members={hook2.result.current.members}
        cachedMembers={hook2.result.current.cachedMembers}
        busy={false}
        progress={null}
        onCancel={vi.fn()}
        outcome={hook2.result.current.outcome}
        selectedResultId={slot1Id}
        onSelectResultId={vi.fn()}
      />,
    );
    expect(screen.getByRole('tab', { name: new RegExp(originalHeroName) })).toBeTruthy();
    expect(screen.queryByRole('tab', { name: /天照/ })).toBeNull();

    hook2.rerender({ account: accB });
    expect([
      hook2.result.current.outcome,
      hook2.result.current.liveOutcome,
      hook2.result.current.cachedMembers,
      hook2.result.current.resultOpen,
    ]).toEqual([null, null, [], false]);
  });

  it('[M-24 & M-20 & L-12] errors.souls 标红阻断求解，狂骨默认 8 火，SP/手动名 customBase 与联动式神 id=336 单人交接均无损', async () => {
    const goToReading = vi.fn();
    const brokenSoulsAccount = {
      data: { name: '晴明', souls: [], errors: { souls: '内存页读取中断' } },
      historyView: false,
    } as unknown as AccountReadState;

    render(<SoulCalculatorPage account={brokenSoulsAccount} goToReading={goToReading} />);
    expect(screen.getByText(/当前快照御魂读取失败（内存页读取中断）/)).toBeTruthy();
    expect((screen.getByRole('button', { name: /开始计算/ }) as HTMLButtonElement).disabled).toBe(
      true,
    );

    const slot = {
      ...createEmptyShikigamiSlot(1),
      soul: { ...createEmptyShikigamiSlot(1).soul, damageBonusMode: 'with-set-bonus' as const },
    };
    render(<LineupShikigamiStatFields slot={slot} onChange={vi.fn()} />);
    expect(
      screen.getAllByRole('textbox').some((el) => (el as HTMLInputElement).value === '8'),
    ).toBe(true);

    const wrapper = ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode>;
    const customPanel = { ...blankPanel, attack: 4567, speed: 125, crit: 0.12, critDamage: 1.6 };
    const { result } = renderHook(() => useHeroPanel(null), { wrapper });
    const spForm = { name: '因幡辉夜姬', star: 6, level: 40, awake: 'awake' as const };
    act(() => result.current.applyExternal(spForm, customPanel));
    expect([result.current.selection.awake, result.current.base.attack]).toEqual(['none', 4567]);

    const manualForm = { name: '手动自定义式神', star: 6, level: 40, awake: 'awake' as const };
    act(() => result.current.applyExternal(manualForm, customPanel));
    expect([result.current.base.attack, result.current.edited]).toEqual([4567, true]);

    const singleCalc = renderHook(() => useSoulCalculator({ data: null } as never));
    const rukia = {
      id: 'r1',
      heroId: '336',
      heroName: '露琪亚',
      star: 6,
      level: 40,
      awake: 'awake' as const,
      metric: 'speed' as const,
      sets: [],
      mainAttrs: {},
      constraints: [],
    };
    act(() => singleCalc.result.current.applyHandoffMember(rukia));
    expect(singleCalc.result.current.hero.selection.name).toBe('朽木露琪亚');
    expect(singleCalc.result.current.hero.base.attack).toBeGreaterThan(2000);

    act(() => result.current.select({ name: '千姬', star: 5, level: 35 }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    fireEvent.click(screen.getAllByRole('button', { name: '前往数据档案' })[0]);
    expect(goToReading).toHaveBeenCalled();
  });
});
