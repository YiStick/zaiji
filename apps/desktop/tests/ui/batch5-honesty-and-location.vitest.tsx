// @vitest-environment jsdom
/**
 * @file 批次 5 UI 回归测试：覆盖 L-08 网页端音量免打扰与乱序拦截、M-20 诚实四态展示及 M-22 原生代理地理检索。
 */
import { act, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  listModels: vi.fn(),
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => mocks.invoke(...args),
}));
vi.mock('../../src/features/desktop-pet/services/pet-model-bridge', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../src/features/desktop-pet/services/pet-model-bridge')
    >();
  return { ...actual, listInstalledPetModels: () => mocks.listModels() };
});

import { AchievementCard } from '../../src/features/account-read/components/AchievementCard';
import { usePetModels } from '../../src/features/desktop-pet/hooks/usePetModels';
import { useAudioSettings } from '../../src/features/multi-launch/hooks/useAudioSettings';
import { AnalysisUnavailableState } from '../../src/features/soul-analysis/components/AnalysisStartPrompt';
import { FullLevelReview } from '../../src/features/soul-discard/components/FullLevelReview';
import { searchPlace } from '../../src/features/virtual-location/location-search';
import { usePlaceSearch } from '../../src/features/virtual-location/usePlaceSearch';

describe('Batch 5 — 网页免打扰、诚实四态展示与虚拟定位原生代理', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
  });

  it('L-08: 网页预览环境不触发音量 IPC 报错，已安装模型乱序回包以最新序号为准', async () => {
    const audio = renderHook(() => useAudioSettings(true));
    expect(mocks.invoke).not.toHaveBeenCalled();
    expect(audio.result.current.error).toBe('');
    expect(audio.result.current.backendError).toBe('');
    audio.unmount();

    let resolveSlow!: (v: unknown[]) => void;
    mocks.listModels
      .mockImplementationOnce(() => new Promise((r) => (resolveSlow = r)))
      .mockResolvedValueOnce([{ id: 'fast', version: '1.0.0', sizeBytes: 10 }]);
    const models = renderHook(() => usePetModels());
    await act(async () => {
      const fastDone = models.result.current.refreshInstalled();
      resolveSlow([{ id: 'stale', version: '1.0.0', sizeBytes: 5 }]);
      await fastDone;
    });
    expect(models.result.current.installed.map((m) => m.id)).toEqual(['fast']);
    models.unmount();
  });

  it('M-20: 诚实区分成就未知状态，以及御魂分析/满级整理的读取失败、未读取与真实 0 件', () => {
    render(
      <AchievementCard
        item={{
          id: 1,
          name: '非酋初级',
          description: '连抽不中',
          finished: null,
          claimed: null,
          rewards: [],
        }}
      />,
    );
    expect(screen.getByText('未知')).toBeTruthy();

    const stateView = render(
      <AnalysisUnavailableState
        snapshot={{ name: '崽', errors: { souls: '句柄超时' } }}
        goToReading={vi.fn()}
      />,
    );
    expect(screen.getByText('御魂数据读取失败')).toBeTruthy();
    stateView.rerender(
      <AnalysisUnavailableState snapshot={{ name: '崽' }} goToReading={vi.fn()} />,
    );
    expect(screen.getByText('御魂数据未读取')).toBeTruthy();
    stateView.rerender(
      <AnalysisUnavailableState snapshot={{ name: '崽', souls: [] }} goToReading={vi.fn()} />,
    );
    expect(screen.getByText('当前账号持有 0 件御魂')).toBeTruthy();

    render(
      <FullLevelReview
        snapshot={{ name: '崽', errors: { souls: '读取异常' } }}
        goToReading={vi.fn()}
      />,
    );
    expect(screen.getByText(/读取失败：读取异常/)).toBeTruthy();
  });

  it('M-22: 桌面端优先调用 search_location_place 原生代理，卸载后慢回包不触发过期回调', async () => {
    Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true });
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    mocks.invoke.mockResolvedValueOnce({ name: '故宫', lat: 39.916, lng: 116.397 });
    expect(await searchPlace('故宫')).toEqual({ name: '故宫', lat: 39.916, lng: 116.397 });
    expect(mocks.invoke).toHaveBeenCalledWith('search_location_place', { query: '故宫' });
    expect(fetchSpy).not.toHaveBeenCalled();

    let resolveLate!: (p: { name: string; lat: number; lng: number }) => void;
    mocks.invoke.mockImplementationOnce(() => new Promise((r) => (resolveLate = r)));
    const onFound = vi.fn();
    const placeHook = renderHook(() => usePlaceSearch(onFound));
    act(() => placeHook.result.current.setQuery('慢请求'));
    let pendingSubmit!: Promise<void>;
    act(() => {
      pendingSubmit = placeHook.result.current.submit();
    });
    placeHook.unmount();
    await act(async () => {
      resolveLate({ name: '慢请求', lat: 30, lng: 120 });
      await pendingSubmit;
    });
    expect(onFound).not.toHaveBeenCalled();
  });
});
