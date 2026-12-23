/** @file 验证共享北京时间的分钟与日期更新，以及窗口恢复和卸载清理。 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useWorkbenchClock } from '../../src/features/workbench/hooks/useWorkbenchClock';
import { useBeijingClock } from '../../src/shared/hooks/useBeijingClock';

afterEach(() => vi.useRealTimers());

it('整分钟跨过北京午夜时更新日期，窗口恢复重新同步并释放计时器', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-10T15:59:59Z'));
  /** view 使用真实 Hook 的计时与清理逻辑，仅替换系统时钟。 */
  const view = renderHook(useWorkbenchClock);
  expect(view.result.current.today).toBe('2026-11-10');
  act(() => vi.advanceTimersByTime(1000));
  expect(view.result.current.today).toBe('2026-11-11');
  vi.setSystemTime(new Date('2026-11-16T00:00:00Z'));
  act(() => window.dispatchEvent(new Event('focus')));
  expect(view.result.current.today).toBe('2026-11-16');
  view.unmount();
  expect(vi.getTimerCount()).toBe(0);
});

it('日历时钟跨过整分钟保持当前结果，到北京午夜才更新', () => {
  vi.useFakeTimers();
  /** start 为北京时间 23:57:59，零点在 121 秒后。 */
  const start = Date.parse('2026-11-24T15:57:59Z');
  vi.setSystemTime(start);
  /** view 采用日历使用的更新频率。 */
  const view = renderHook(() => useBeijingClock('day'));
  act(() => vi.advanceTimersByTime(120_000));
  expect(view.result.current).toEqual({ now: start, today: '2026-11-24' });
  act(() => vi.advanceTimersByTime(1000));
  expect(view.result.current.today).toBe('2026-11-25');
  vi.setSystemTime(new Date('2026-11-26T00:00:00Z'));
  act(() => document.dispatchEvent(new Event('visibilitychange')));
  expect(view.result.current.today).toBe('2026-11-26');
  view.unmount();
  expect(vi.getTimerCount()).toBe(0);
});
