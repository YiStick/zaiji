/** @file 验证计算线程的十五套请求、真实进度、停止与过期回调隔离。 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { AccountReadState } from '../../src/features/account-read/overview';
import { useSoulCalculator } from '../../src/features/soul-calculator/hooks/useSoulCalculator';
import { resultCacheKey } from '../../src/features/soul-calculator/model/result-cache';

/** 仅为计算 Hook 提供原始库存，其余账号功能不在本测试范围。 */
const account = { data: { souls: [] } } as unknown as AccountReadState;
/** 可手动发送事件的工作线程，记录是否真实终止。 */
class ControlledWorker {
  /** created 追踪本测试的实例；回调由业务 Hook 注册。 */
  static created: ControlledWorker[] = [];
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage = vi.fn();
  terminate = vi.fn();
  /** 构造新线程替身。 */
  constructor() {
    ControlledWorker.created.push(this);
  }
  /** 模拟线程消息。@param data 搜索事件。@returns 无返回值。 */
  send(data: unknown): void {
    this.onmessage?.({ data } as MessageEvent);
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.removeItem(resultCacheKey);
});

it('请求前十五套，真实访问量更新；停止后忽略旧消息、错误并允许重算', () => {
  ControlledWorker.created = [];
  vi.stubGlobal('Worker', ControlledWorker);
  const { result, unmount } = renderHook(() => useSoulCalculator(account));
  act(() => result.current.calculate());
  const first = ControlledWorker.created[0];
  expect(first.postMessage).toHaveBeenCalledWith(
    expect.objectContaining({ options: expect.objectContaining({ resultLimit: 15 }) }),
  );
  act(() => first.send({ type: 'progress', visited: 8192, checked: 200 }));
  expect(result.current.progress).toEqual({ type: 'progress', visited: 8192, checked: 200 });
  act(() => result.current.cancel());
  expect(first.terminate).toHaveBeenCalledOnce();
  expect(result.current.busy).toBe(false);
  expect(result.current.progress).toBeNull();
  act(() => result.current.calculate());
  act(() => {
    first.send({ type: 'result', outcome: { result: null, results: [], checked: 999 } });
    first.onerror?.();
  });
  expect(result.current.busy).toBe(true);
  expect(result.current.last).toBeNull();
  expect(result.current.error).toBe('');
  const second = ControlledWorker.created[1];
  act(() => second.onerror?.());
  expect(result.current.busy).toBe(false);
  expect(result.current.error).toContain('计算线程发生错误');
  expect(second.terminate).toHaveBeenCalledOnce();
  act(() => result.current.calculate());
  const third = ControlledWorker.created[2];
  unmount();
  expect(third.terminate).toHaveBeenCalledOnce();
  third.send({
    type: 'result',
    outcome: { result: null, results: [], checked: 0, truncated: false, incomplete: 0 },
  });
  expect(localStorage.getItem(resultCacheKey)).toBeNull();
});

it('线程启动或发送失败时解锁，并保留明确错误', () => {
  /** 线程构造失败不能留下无法关闭的忙碌弹框。 */
  vi.stubGlobal(
    'Worker',
    class {
      constructor() {
        throw new Error('启动失败');
      }
    },
  );
  const { result } = renderHook(() => useSoulCalculator(account));
  act(() => result.current.calculate());
  expect(result.current.busy).toBe(false);
  expect(result.current.error).toContain('无法启动计算线程，请重试');
  vi.stubGlobal('Worker', ControlledWorker);
  act(() => result.current.calculate());
  expect(result.current.busy).toBe(true);
});
