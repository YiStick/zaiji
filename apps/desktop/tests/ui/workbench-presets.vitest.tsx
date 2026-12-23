/** @file 验证工作台标题栏精简多开方案启动器：方案总数/名称/排列方式、一键启动、危险关闭二次确认与悬停预览。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type {
  InstanceStatus,
  MultiPreset,
  PresetLaunchProgress,
} from '../../src/features/multi-launch/presets';
import { WorkbenchPage } from '../../src/features/workbench/WorkbenchPage';
import {
  makeLaunchProgress,
  makeTestPreset,
  stoppedStatesFor,
  testMonitor,
} from './workbench-presets-fixture';
import { waitForDialogClosed } from './ui-test-helpers';

/** 模拟多开公共入口状态，隔离真实游戏进程与显示器枚举。 */
const mockMulti = vi.hoisted(() => ({
  presets: [] as MultiPreset[],
  root: 'C:\\Games\\Onmyoji',
  states: {} as Record<string, InstanceStatus>,
  busy: '' as '' | 'launch' | 'arrange' | 'close',
  busyPresetId: null as string | null,
  progress: null as PresetLaunchProgress | null,
  cancelBatch: { current: false },
  launchPreset: vi.fn(async () => {}),
  arrangePreset: vi.fn(async () => true),
  bringPresetToFront: vi.fn(async () => {}),
  closePreset: vi.fn(async () => {}),
}));

vi.mock('../../src/features/multi-launch/presets', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/features/multi-launch/presets')>();
  return {
    ...actual,
    useMultiPresets: () => ({
      data: {
        version: 1 as const,
        activeId: mockMulti.presets[0]?.id ?? '',
        presets: mockMulti.presets,
      },
      presets: mockMulti.presets,
      activeId: mockMulti.presets[0]?.id ?? '',
      activePreset: mockMulti.presets[0],
      root: mockMulti.root,
      selectPreset: vi.fn(),
      createPreset: vi.fn(),
      duplicatePreset: vi.fn(),
      renamePreset: vi.fn(),
      togglePinned: vi.fn(),
      deletePreset: vi.fn(),
      updatePreset: vi.fn(),
      updateActivePreset: vi.fn(),
      setRoot: vi.fn(),
    }),
    usePresetRuntime: () => ({
      states: mockMulti.states,
      monitors: [testMonitor],
      busy: mockMulti.busy,
      busyPresetId: mockMulti.busyPresetId,
      progress: mockMulti.progress,
      message: '',
      messagePersistent: false,
      error: '',
      dismissMessage: vi.fn(),
      cancelBatch: mockMulti.cancelBatch,
      refreshMonitors: vi.fn(async () => [testMonitor]),
      launchPreset: mockMulti.launchPreset,
      arrangePreset: mockMulti.arrangePreset,
      bringPresetToFront: mockMulti.bringPresetToFront,
      closePreset: mockMulti.closePreset,
      getSummary: (preset: MultiPreset) => actual.summarizePresetRun(preset, mockMulti.states),
    }),
  };
});

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  localStorage.clear();
  const initial = [
    {
      ...makeTestPreset('p-normal', '日常双开', false, 2000),
      layout: { mode: 'cascade' as const, columns: 2, gap: 8, margin: 12 },
    },
    makeTestPreset('p-pinned', '魂土三开', true, 1000),
  ];
  Object.assign(mockMulti, {
    root: 'C:\\Games\\Onmyoji',
    busy: '',
    busyPresetId: null,
    progress: null,
    presets: initial,
    states: stoppedStatesFor(initial),
  });
  mockMulti.cancelBatch.current = false;
  mockMulti.launchPreset.mockClear();
  mockMulti.arrangePreset.mockClear();
  mockMulti.bringPresetToFront.mockClear();
  mockMulti.closePreset.mockClear();
});

afterEach(() => vi.unstubAllGlobals());

it('未运行时标题栏只展示方案总数/名称/排列方式与一键启动，不显示排列和关闭，悬停切换布局预览', () => {
  const onOpenWindows = vi.fn();
  render(<WorkbenchPage snapshot={null} onReading={vi.fn()} onOpenWindows={onOpenWindows} />);
  expect(screen.queryByRole('button', { name: /设为启动页|排列|关闭/ })).toBeNull();
  const trigger = screen.getByRole('button', { name: '共 2 套 · 魂土三开 · 整齐网格' });
  expect(screen.getByRole('button', { name: '一键启动' }).className).toContain('z-btn-primary');

  fireEvent.click(trigger);
  const menu = screen.getByRole('region', { name: '多开方案列表' });
  expect(within(menu).getByText('多开方案（共 2 套）')).toBeTruthy();
  expect(within(menu).queryByRole('button', { name: /排列|关闭|置顶/ })).toBeNull();
  const rows = within(menu).getAllByRole('listitem');
  expect(within(rows[0]).getByText('整齐网格')).toBeTruthy();
  expect(within(rows[1]).getByText('错落排列')).toBeTruthy();
  expect(screen.getByLabelText('方案排列预览：魂土三开')).toBeTruthy();

  fireEvent.mouseEnter(rows[1]);
  expect(screen.getByLabelText('方案排列预览：日常双开')).toBeTruthy();

  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('region', { name: '多开方案列表' })).toBeNull();
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole('button', { name: '前往管理方案 →' }));
  expect(onOpenWindows).toHaveBeenCalledOnce();
});

it('运行中显示危险关闭按钮且先弹出二次确认，取消不关闭、确认后才关闭，同时无排列按钮', async () => {
  mockMulti.states = {
    'p-pinned-w1': { pid: 101, running: true },
    'p-pinned-w2': { pid: null, running: false },
    'p-normal-w1': { pid: 201, running: true },
    'p-normal-w2': { pid: 202, running: true },
  };
  const onOpenWindows = vi.fn();
  const view = render(
    <WorkbenchPage snapshot={null} onReading={vi.fn()} onOpenWindows={onOpenWindows} />,
  );
  expect(screen.queryByRole('button', { name: /排列/ })).toBeNull();

  /** 标题栏关闭按钮使用醒目危险类，点击弹出二次确认，取消不调用 closePreset。 */
  const headerClose = screen.getByRole('button', { name: '关闭' });
  expect(headerClose.className).toContain('wb-danger-btn');
  fireEvent.click(headerClose);
  const cancelDialog = screen.getByRole('alertdialog');
  expect(within(cancelDialog).getByText(/魂土三开.*1 个游戏窗口/)).toBeTruthy();
  fireEvent.click(within(cancelDialog).getByRole('button', { name: '取消' }));
  await waitForDialogClosed('alertdialog');
  expect(mockMulti.closePreset).not.toHaveBeenCalled();

  /** 下拉菜单中全部运行的方案显示置灰「已运行」与危险「关闭」，确认后才调用 closePreset。 */
  fireEvent.click(screen.getByRole('button', { name: '共 2 套 · 魂土三开 · 整齐网格' }));
  expect(
    (screen.getByRole('button', { name: '已运行 日常双开' }) as HTMLButtonElement).disabled,
  ).toBe(true);
  const rowClose = screen.getByRole('button', { name: '关闭 日常双开' });
  expect(rowClose.className).toContain('wb-danger-btn');
  fireEvent.click(rowClose);
  const confirmDialog = screen.getByRole('alertdialog');
  expect(within(confirmDialog).getByText(/日常双开.*2 个游戏窗口/)).toBeTruthy();
  fireEvent.click(within(confirmDialog).getByRole('button', { name: '确认关闭' }));
  await waitFor(() =>
    expect(mockMulti.closePreset).toHaveBeenCalledWith(mockMulti.presets[0], true),
  );
  await waitForDialogClosed('alertdialog');
  expect(mockMulti.arrangePreset).not.toHaveBeenCalled();

  /** 未配置目录显示配置目录按钮；启动中展示进度弹框并支持取消。 */
  mockMulti.root = '';
  mockMulti.busy = 'launch';
  mockMulti.busyPresetId = 'p-pinned';
  mockMulti.progress = makeLaunchProgress('p-pinned', '魂土三开');
  view.rerender(
    <WorkbenchPage snapshot={null} onReading={vi.fn()} onOpenWindows={onOpenWindows} />,
  );
  fireEvent.click(screen.getByRole('button', { name: '配置目录' }));
  expect(onOpenWindows).toHaveBeenCalledOnce();
  expect(screen.getByRole('dialog', { name: '正在启动「魂土三开」' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '取消剩余启动' }));
  expect(mockMulti.cancelBatch.current).toBe(true);
});
