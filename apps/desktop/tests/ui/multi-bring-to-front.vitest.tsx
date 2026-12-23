// @vitest-environment jsdom
/** @file 验证 BringToFrontButton、工作台标题栏与下拉行、多开批量工具栏前置交互与右上角提示。 */
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MultiLaunchToolbar } from '../../src/features/multi-launch/components/MultiLaunchToolbar';
import { MultiOperationProgress } from '../../src/features/multi-launch/components/MultiOperationProgress';
import { useLaunchActions } from '../../src/features/multi-launch/hooks/useLaunchActions';
import {
  BringToFrontButton,
  summarizePresetRun,
  type InstanceStatus,
  type MultiPreset,
} from '../../src/features/multi-launch/presets';
import { WorkbenchPresetLauncher } from '../../src/features/workbench/components/WorkbenchPresetLauncher';
import { OperationNotice } from '@zaiji/ui';
import { makeTestPreset, testMonitor } from './workbench-presets-fixture';

/** 隔离原生 Tauri `invoke`，验证前置命令与反馈流转。 */
const native = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));

describe('窗口一键前置按钮、工作台与多开批量工具栏交互', () => {
  beforeEach(() => {
    localStorage.clear();
    native.invoke.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('BringToFrontButton、工作台标题栏与下拉行均正确排布并触发前置', () => {
    const onBtn = vi.fn();
    const { rerender } = render(
      <BringToFrontButton runningCount={0} label="前置" targetName="魂土" onBringToFront={onBtn} />,
    );
    const idleBtn = screen.getByRole('button', { name: '前置 魂土' }) as HTMLButtonElement;
    expect(idleBtn.disabled).toBe(true);
    expect(idleBtn.title).toBe('没有运行中的窗口可前置');

    rerender(
      <BringToFrontButton
        runningCount={2}
        label="前置"
        targetName="魂土"
        size="compact"
        onBringToFront={onBtn}
      />,
    );
    const compactBtn = screen.getByRole('button', { name: '前置 魂土' }) as HTMLButtonElement;
    expect(compactBtn.disabled).toBe(false);
    expect(compactBtn.title).toBe('将「魂土」运行中的 2 个窗口提到前台');
    expect(compactBtn.className).toContain('wb-launcher-row-btn');
    fireEvent.click(compactBtn);
    expect(onBtn).toHaveBeenCalledOnce();

    const p1 = makeTestPreset('p1', '魂土三开', true, 200);
    const p2 = makeTestPreset('p2', '日常双开', false, 100);
    const states: Record<string, InstanceStatus> = {
      'p1-w1': { pid: 11, running: true },
      'p1-w2': { pid: 12, running: true },
      'p2-w1': { pid: 21, running: true },
      'p2-w2': { pid: null, running: false },
    };
    const bringPresetToFront = vi.fn(async () => {});
    const controller = {
      accounts: [],
      ordered: [p1, p2],
      featured: p1,
      rootConfigured: true,
      runtime: {
        states,
        monitors: [testMonitor],
        busy: '' as const,
        busyPresetId: null,
        progress: null,
        message: '',
        messagePersistent: false,
        error: '',
        dismissMessage: vi.fn(),
        cancelBatch: { current: false },
        refreshMonitors: vi.fn(async () => [testMonitor]),
        launchPreset: vi.fn(async () => {}),
        arrangePreset: vi.fn(async () => true),
        bringPresetToFront,
        closePreset: vi.fn(async () => {}),
        getSummary: (preset: MultiPreset) => summarizePresetRun(preset, states),
      },
    };
    const { container } = render(<WorkbenchPresetLauncher controller={controller} />);
    const headerButtons = [...container.querySelectorAll('.wb-launcher > button')];
    expect(headerButtons.map((btn) => btn.textContent?.trim())).toEqual([
      '共 2 套 · 魂土三开 · 整齐网格',
      '前置',
      '关闭',
    ]);
    fireEvent.click(headerButtons[1]);
    expect(bringPresetToFront).toHaveBeenCalledWith(p1);

    fireEvent.click(headerButtons[0]);
    const menu = screen.getByRole('region', { name: '多开方案列表' });
    const rows = within(menu).getAllByRole('listitem');
    expect([...rows[1].querySelectorAll('button')].map((btn) => btn.textContent?.trim())).toEqual([
      '补启剩余',
      '前置',
      '关闭',
    ]);
    fireEvent.click(within(rows[1]).getByRole('button', { name: '前置 日常双开' }));
    expect(bringPresetToFront).toHaveBeenCalledWith(p2);
    expect(screen.queryByRole('region', { name: '多开方案列表' })).toBeNull();
  });

  it('多开批量工具栏前置按钮顺序、useLaunchActions.bringToFront 与右上角提示协同', async () => {
    const onFront = vi.fn();
    render(
      <MultiLaunchToolbar
        total={2}
        selected={2}
        running={1}
        runningSelected={1}
        startable={1}
        busy=""
        canClose
        onSelect={vi.fn()}
        onStart={vi.fn()}
        onBringToFront={onFront}
        onClose={vi.fn()}
      />,
    );
    const batchGroup = screen.getByRole('group', { name: '批量窗口操作' });
    const batchButtons = [...batchGroup.querySelectorAll('.multi-batch-actions button')];
    expect(batchButtons.map((btn) => btn.textContent?.trim())).toEqual([
      '启动勾选窗口',
      '前置勾选窗口',
      '关闭勾选窗口',
    ]);
    fireEvent.click(batchButtons[1]);
    expect(onFront).toHaveBeenCalledOnce();

    native.invoke.mockResolvedValueOnce({ brought: 2, restored: 1, missing: 0 });
    let noticeMsg = '';
    const { result } = renderHook(() =>
      useLaunchActions({
        saved: { root: 'D:\\Game', profiles: [] },
        highDpi: true,
        sized: { current: {} },
        initializing: { current: new Set<string>() },
        setStates: vi.fn(),
        setError: vi.fn(),
        setBusy: vi.fn(),
        setMessage: (msg) => {
          noticeMsg = msg;
        },
        accounts: [],
      }),
    );
    await act(async () => {
      await result.current.bringToFront(['w1', 'w2']);
    });
    const progressView = render(<MultiOperationProgress busy="front" layoutBusy={false} />);
    expect(progressView.container.firstChild).toBeNull();
    render(
      <OperationNotice items={[{ id: 'front-notice', message: noticeMsg }]} onDismiss={vi.fn()} />,
    );
    expect(screen.getByRole('status').textContent).toContain(
      '已前置 2 个窗口（含恢复 1 个最小化窗口）。',
    );
  });
});
