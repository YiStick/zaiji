/** @file 验证单式神与整队顶部横栏+三列工作台及超宽 2xl 结果弹框闭环交互。 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AccountReadState } from '../../src/features/account-read/overview';
import { SoulCalculatorPage } from '../../src/features/soul-calculator/SoulCalculatorPage';
import { TeamMemberEditor } from '../../src/features/soul-calculator/components/TeamMemberEditor';
import { blankPanel } from '../../src/features/soul-calculator/model/config';
import { resultCacheKey } from '../../src/features/soul-calculator/model/result-cache';
import { teamResultCacheKey } from '../../src/features/soul-calculator/model/team-result-cache';
import type { SearchWorkerResponse } from '../../src/features/soul-calculator/model/worker-protocol';
import { cachedOutcome } from '../soul-cache-fixture';
import {
  getChoiceTrigger,
  openChoiceMenu,
  selectChoiceOption,
  waitForDialogClosed,
} from './ui-test-helpers';

/** 手动驱动进度与结果的异步 Worker 替身。 */
class AsyncCalcWorker {
  static latest: AsyncCalcWorker | null = null;
  onmessage: ((event: MessageEvent<SearchWorkerResponse>) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() {
    AsyncCalcWorker.latest = this;
  }
  postMessage(): void {}
  terminate(): void {}
  emit(data: SearchWorkerResponse): void {
    this.onmessage?.({ data } as MessageEvent<SearchWorkerResponse>);
  }
}

const mockAccount = {
  data: { name: '工作台测试号', souls: [], heroes: [] },
  snapshots: {},
  activePid: 1,
  historyView: false,
  selectAccount: vi.fn(),
} as unknown as AccountReadState;

afterEach(() => {
  AsyncCalcWorker.latest = null;
  vi.unstubAllGlobals();
  localStorage.removeItem(resultCacheKey);
  localStorage.removeItem(teamResultCacheKey);
});

describe('御魂计算顶部横栏+三列工作台与超宽结果弹框全闭环', () => {
  it('单式神：开始计算直出 2xl 进度弹框、取消关闭、完成后支持详览/全部列表切换与顶栏胶囊重开', async () => {
    vi.stubGlobal('Worker', AsyncCalcWorker);
    render(<SoulCalculatorPage account={mockAccount} goToReading={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: '开始计算' }));
    const progressModal = screen.getByRole('dialog', { name: '御魂计算结果' });
    expect(progressModal.getAttribute('data-size')).toBe('2xl');
    expect(within(progressModal).getByRole('progressbar', { name: '御魂计算进度' })).toBeTruthy();
    act(() => AsyncCalcWorker.latest?.emit({ type: 'progress', visited: 512, checked: 30 }));
    expect(progressModal.textContent).toContain('512');

    /** 无历史结果时点停止计算，同步关闭弹框避免残留空白模态。 */
    fireEvent.click(within(progressModal).getByRole('button', { name: '停止计算' }));
    await waitForDialogClosed('dialog', '御魂计算结果');

    fireEvent.click(screen.getByRole('button', { name: '开始计算' }));
    const dialog = screen.getByRole('dialog', { name: '御魂计算结果' });
    act(() => AsyncCalcWorker.latest?.emit({ type: 'result', outcome: cachedOutcome }));
    expect(dialog.textContent).toContain('当前找到的 1 套方案');
    expect(within(dialog).queryByRole('button', { name: '展开全部方案' })).toBeNull();
    expect(within(dialog).queryByText('查看本次计算条件')).toBeNull();
    expect(within(dialog).queryByRole('group', { name: '六号位御魂轮盘' })).toBeNull();
    expect(within(dialog).getByLabelText('六槽位御魂明细').children).toHaveLength(6);
    selectChoiceOption('结果排序方式', '速度最高', dialog);
    expect(dialog.textContent).toContain('按速度最高重排');

    fireEvent.click(within(dialog).getByRole('button', { name: '返回修改条件' }));
    await waitForDialogClosed('dialog', '御魂计算结果');
    expect(screen.getByRole('button', { name: '查看上次结果' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '重新计算' })).toBeTruthy();
  });

  it('整队模式：顶部横栏集成配速轴与成员设置、下方三列布局，开始整队配装直出 2xl 结果弹框与顶栏胶囊', async () => {
    vi.stubGlobal('Worker', AsyncCalcWorker);
    const { container } = render(
      <SoulCalculatorPage account={mockAccount} goToReading={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole('tab', { name: '整队联合配装' }));

    expect(container.querySelector('.z-workbench-header-band')).not.toBeNull();
    expect(
      container.querySelector('.z-workbench-columns[data-columns="weighted-3"]'),
    ).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '开始整队配装' }));
    const teamDialog = screen.getByRole('dialog', { name: '整队联合配装结果' });
    expect(teamDialog.getAttribute('data-size')).toBe('2xl');
    expect(within(teamDialog).getByRole('progressbar', { name: '整队联合配装进度' })).toBeTruthy();
    const teamProgress = {
      phase: 'candidates' as const,
      memberIndex: 0,
      totalMembers: 2,
      memberName: '千姬',
      visited: 20,
      checked: 6,
    };
    act(() => AsyncCalcWorker.latest?.emit({ type: 'team-progress', progress: teamProgress }));
    expect(teamDialog.textContent).toContain('生成单成员候选池');
    fireEvent.click(within(teamDialog).getByRole('button', { name: '停止计算' }));
    await waitForDialogClosed('dialog', '整队联合配装结果');

    fireEvent.click(screen.getByRole('button', { name: '开始整队配装' }));
    const solvedDialog = screen.getByRole('dialog', { name: '整队联合配装结果' });
    const pieces = [1, 2, 3, 4, 5, 6].map((p) => ({
      uid: `u-${p}`,
      suitId: 300010,
      equipId: 100006 + p * 10000,
      strongLevel: 15,
    }));
    const selected = [
      {
        status: 'valid' as const,
        profileId: 'slot-1',
        snapshotId: 'snap',
        scope: 'panel' as const,
        score: 158,
        reasons: [],
        panel: { ...blankPanel, speed: 158, crit: 1 },
        pieces,
        uids: pieces.map((p) => p.uid),
      },
    ];
    act(() =>
      AsyncCalcWorker.latest?.emit({
        type: 'team-result',
        outcome: {
          allocation: {
            status: 'optimal-in-pools',
            scope: 'candidate-pools',
            visited: 10,
            truncated: false,
            reasons: [],
            rejected: 0,
            limitedPools: 0,
            unboundedTasks: [],
            selected,
          },
          memberSummaries: [],
          usedResidualExpansion: false,
        },
      }),
    );
    expect(solvedDialog.textContent).toContain('零冲突已核验（共 6 件独立御魂）');
    fireEvent.click(within(solvedDialog).getByRole('button', { name: '返回修改条件' }));
    await waitForDialogClosed('dialog', '整队联合配装结果');
    expect(screen.getByText('零冲突 6 件')).toBeTruthy();
    expect(screen.getByRole('button', { name: '重新整队配装' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '查看整队结果' }));
    expect(screen.getByRole('dialog', { name: '整队联合配装结果' })).toBeTruthy();
  });

  it('覆盖先品级后式神交互顺序、顶框直输搜索、4+首领2保态、裸面板恢复与空活跃成员回退分支', () => {
    render(<SoulCalculatorPage account={mockAccount} goToReading={vi.fn()} />);
    const panel = screen.getByRole('region', { name: '式神基础面板' });
    const rarityGroup = within(panel).getByRole('radiogroup', { name: '稀有度筛选' });
    const heroCombobox = within(panel).getByRole('combobox', { name: '选择式神参考面板' });
    expect(
      rarityGroup.compareDocumentPosition(heroCombobox) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    const heroList = openChoiceMenu('选择式神参考面板', panel);
    expect(heroList.querySelector('input')).toBeNull();
    fireEvent.change(heroCombobox, { target: { value: '天照' } });
    fireEvent.keyDown(heroCombobox, { key: 'Enter' });
    expect(getChoiceTrigger('选择式神参考面板', panel).textContent).toContain('天照');

    fireEvent.click(screen.getByRole('button', { name: '4+首领2' }));
    selectChoiceOption('套装 2', /鬼灵歌伎/);
    expect(screen.getByRole('button', { name: '4+首领2' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(screen.getByRole('button', { name: '4+2 指定' }).getAttribute('aria-pressed')).toBe(
      'false',
    );

    const { container } = render(
      <TeamMemberEditor
        members={[]}
        activeMember={null}
        onSelect={vi.fn()}
        onAdd={vi.fn()}
        onRemove={vi.fn()}
        onMove={vi.fn()}
        onUpdate={vi.fn()}
        relationSlot={<div data-testid="rel-fallback">空成员保留约束槽</div>}
      />,
    );
    expect(screen.getByTestId('rel-fallback')).toBeTruthy();
    expect(container.querySelector('[aria-label="当前成员式神设置"]')).toBeNull();
  });
});
