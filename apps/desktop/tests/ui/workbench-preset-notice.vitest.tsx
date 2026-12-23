// @vitest-environment jsdom
/** @file 验证工作台多开启动与关闭结果统一使用右上角提示、五秒倒计时、持久化及错误保留。 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { InstanceStatus, MultiPreset } from '../../src/features/multi-launch/presets';
import { WorkbenchPage } from '../../src/features/workbench/WorkbenchPage';
import { makeTestPreset, stoppedStatesFor, testMonitor } from './workbench-presets-fixture';

/** 模拟工作台多开运行状态，精准控制右上角消息、持久化标记与内联错误。 */
const mockRuntime = vi.hoisted(() => ({
  presets: [] as MultiPreset[],
  states: {} as Record<string, InstanceStatus>,
  message: '',
  messagePersistent: false,
  error: '',
  dismissMessage: vi.fn(),
}));

vi.mock('../../src/features/multi-launch/presets', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/features/multi-launch/presets')>();
  return {
    ...actual,
    useMultiPresets: () => ({
      data: {
        version: 1 as const,
        activeId: mockRuntime.presets[0]?.id ?? '',
        presets: mockRuntime.presets,
      },
      presets: mockRuntime.presets,
      activeId: mockRuntime.presets[0]?.id ?? '',
      activePreset: mockRuntime.presets[0],
      root: 'C:\\Games\\Onmyoji',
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
      states: mockRuntime.states,
      monitors: [testMonitor],
      busy: '' as const,
      busyPresetId: null,
      progress: null,
      message: mockRuntime.message,
      messagePersistent: mockRuntime.messagePersistent,
      error: mockRuntime.error,
      dismissMessage: mockRuntime.dismissMessage,
      cancelBatch: { current: false },
      refreshMonitors: vi.fn(async () => [testMonitor]),
      launchPreset: vi.fn(async () => {}),
      arrangePreset: vi.fn(async () => true),
      bringPresetToFront: vi.fn(async () => {}),
      closePreset: vi.fn(async () => {}),
      getSummary: (preset: MultiPreset) => actual.summarizePresetRun(preset, mockRuntime.states),
    }),
  };
});

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  localStorage.clear();
  /** initial 构造一套置顶多开方案供工作台标题栏渲染。 */
  const initial = [makeTestPreset('p-pinned', '魂土三开', true, 1000)];
  mockRuntime.presets = initial;
  mockRuntime.states = stoppedStatesFor(initial);
  mockRuntime.message = '';
  mockRuntime.messagePersistent = false;
  mockRuntime.error = '';
  mockRuntime.dismissMessage.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('工作台启动完成提示显示在右上角，轮询重渲染不重置五秒计时，并支持手动关闭', async () => {
  vi.useFakeTimers();
  mockRuntime.message = '启动队列已完成，已就绪 7 个窗口，用时 9.3 秒。';
  const view = render(<WorkbenchPage snapshot={null} onReading={vi.fn()} />);

  /** notice 应渲染为右上角 div.z-toast-item[role="status"]，不再出现正文顶部内联「知道了」按钮。 */
  const notice = screen
    .getByText('启动队列已完成，已就绪 7 个窗口，用时 9.3 秒。')
    .closest('[role="status"]');
  expect(notice?.getAttribute('role')).toBe('status');
  expect(notice?.className).toContain('z-toast-item');
  expect(screen.queryByRole('button', { name: '知道了' })).toBeNull();

  await act(async () => {
    await vi.advanceTimersByTimeAsync(3000);
  });
  /** 模拟轮询刷新运行态触发重渲染，稳定 dismissMessage 不得重置倒计时。 */
  mockRuntime.states = {
    'p-pinned-w1': { pid: 101, running: true },
    'p-pinned-w2': { pid: 102, running: true },
  };
  view.rerender(<WorkbenchPage snapshot={null} onReading={vi.fn()} />);

  await act(async () => {
    await vi.advanceTimersByTimeAsync(1999);
  });
  expect(mockRuntime.dismissMessage).not.toHaveBeenCalled();

  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
  expect(mockRuntime.dismissMessage).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole('button', { name: '关闭通知' }));
  expect(mockRuntime.dismissMessage).toHaveBeenCalledTimes(2);
});

it('工作台关闭完成提示显示在右上角，支持五秒自动关闭与手动关闭', async () => {
  vi.useFakeTimers();
  mockRuntime.message = '已关闭「魂土三开」的 2 个窗口。';
  render(<WorkbenchPage snapshot={null} onReading={vi.fn()} />);

  const notice = screen.getByText('已关闭「魂土三开」的 2 个窗口。').closest('[role="status"]');
  expect(notice?.getAttribute('role')).toBe('status');
  expect(screen.queryByRole('button', { name: '知道了' })).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: '关闭通知' }));
  expect(mockRuntime.dismissMessage).toHaveBeenCalledTimes(1);

  await act(async () => {
    await vi.advanceTimersByTimeAsync(5000);
  });
  expect(mockRuntime.dismissMessage).toHaveBeenCalledTimes(2);
});

it('持久化提示超过五秒仍保留，直到用户手动点击关闭', async () => {
  vi.useFakeTimers();
  mockRuntime.message = '游戏更新已完成，首个窗口已关闭。请重新启动多开。';
  mockRuntime.messagePersistent = true;
  render(<WorkbenchPage snapshot={null} onReading={vi.fn()} />);

  expect(
    screen.getByText(mockRuntime.message).closest('[role="status"]')?.getAttribute('role'),
  ).toBe('status');
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10_000);
  });
  expect(mockRuntime.dismissMessage).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: '关闭通知' }));
  expect(mockRuntime.dismissMessage).toHaveBeenCalledTimes(1);
});

it('短时右上角提示五秒收起后，内联错误详情仍保留在页面中', async () => {
  vi.useFakeTimers();
  mockRuntime.message = '已关闭「魂土三开」的 1 个窗口。';
  mockRuntime.error = '1 个窗口关闭失败：Error: denied';
  const view = render(<WorkbenchPage snapshot={null} onReading={vi.fn()} />);
  /** dismiss 真实清空消息并重渲染，模拟点击或超时后的页面状态。 */
  mockRuntime.dismissMessage.mockImplementation(() => {
    mockRuntime.message = '';
    view.rerender(<WorkbenchPage snapshot={null} onReading={vi.fn()} />);
  });

  expect(
    screen.getByText('已关闭「魂土三开」的 1 个窗口。').closest('[role="status"]'),
  ).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain('1 个窗口关闭失败：Error: denied');

  await act(async () => {
    await vi.advanceTimersByTimeAsync(5000);
  });
  expect(screen.queryByText('已关闭「魂土三开」的 1 个窗口。')).toBeNull();
  expect(screen.getByRole('alert').textContent).toContain('1 个窗口关闭失败：Error: denied');
});
