/** @file 补齐 app/ReferencePages、AnalysisPages、ActivePage 与 useBindingNoticeRequest 的懒加载与事件分支。 */
import { act, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const appMocks = vi.hoisted(() => ({
  listen: vi.fn(),
}));

vi.mock('@tauri-apps/api/event', () => ({
  listen: (...args: unknown[]) => appMocks.listen(...args),
}));
vi.mock('../../src/features/fengmo/FengmoPage', () => ({
  FengmoPage: () => <div>mock-fengmo-page</div>,
}));
vi.mock('../../src/features/virtual-location/VirtualLocationPage', () => ({
  VirtualLocationPage: () => <div>mock-virtual-location-page</div>,
}));
vi.mock('../../src/features/soul-analysis/SoulAnalysisPage', () => ({
  SoulAnalysisPage: () => <div>mock-soul-analysis-page</div>,
}));
vi.mock('../../src/features/lineup-configurations/LineupConfigurationsPage', () => ({
  LineupConfigurationsPage: () => <div>mock-lineup-config-page</div>,
}));

import { ActivePage } from '../../src/app/ActivePage';
import { AnalysisPages } from '../../src/app/AnalysisPages';
import { navigation } from '../../src/app/navigation';
import { ReferencePages } from '../../src/app/ReferencePages';
import { useBindingNoticeRequest } from '../../src/app/useBindingNoticeRequest';
import type { AccountReadState } from '../../src/features/account-read/overview';
import type { useDesktopPet } from '../../src/features/desktop-pet/hooks/useDesktopPet';

/** 构造最小账号状态替身。@returns 账号状态。 */
function mockAccount(): AccountReadState {
  return {
    clients: [],
    activePid: 1001,
    snapshots: {},
    loading: false,
    error: '',
    refreshClients: vi.fn(async () => {}),
    readClient: vi.fn(async () => {}),
    selectPid: vi.fn(),
  } as unknown as AccountReadState;
}

afterEach(() => {
  vi.unstubAllGlobals();
  appMocks.listen.mockReset();
});

describe('b95 app 路由懒加载与绑定提醒监听覆盖', () => {
  it('覆盖 ReferencePages(fengmo/virtual-location)、AnalysisPages(soul-analysis) 与 ActivePage(lineup-configurations)', async () => {
    const r1 = render(<ReferencePages section="fengmo" />);
    expect(await screen.findByText('mock-fengmo-page')).toBeTruthy();
    r1.unmount();

    const r2 = render(<ReferencePages section="virtual-location" />);
    expect(await screen.findByText('mock-virtual-location-page')).toBeTruthy();
    r2.unmount();

    const account = mockAccount();
    const r3 = render(
      <AnalysisPages
        section="soul-analysis"
        account={account}
        goToReading={vi.fn()}
        onOpenSection={vi.fn()}
      />,
    );
    expect(await screen.findByText('mock-soul-analysis-page')).toBeTruthy();
    r3.unmount();

    const pet = {
      enabled: false,
      ready: true,
      busy: false,
      error: '',
      changeEnabled: vi.fn(async () => {}),
    } as unknown as ReturnType<typeof useDesktopPet>;
    const r4 = render(
      <ActivePage
        section="lineup-configurations"
        page={navigation[5]}
        account={account}
        knownRoles={[]}
        multiAccounts={[]}
        pet={pet}
        theme="dream"
        onTheme={vi.fn()}
        onSection={vi.fn()}
        onDetectClients={vi.fn()}
        onRereadCurrentRole={vi.fn()}
      />,
    );
    expect(await screen.findByText('mock-lineup-config-page')).toBeTruthy();
    r4.unmount();
  });

  it('覆盖 useBindingNoticeRequest 回调触发、卸载后延迟解绑及 listen 抛错分支', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    const selectPage = vi.fn();
    let emitOpen: (() => void) | undefined;
    const stopFirst = vi.fn();
    appMocks.listen.mockImplementationOnce(async (_name: string, cb: () => void) => {
      emitOpen = cb;
      return stopFirst;
    });
    const h1 = renderHook(() => useBindingNoticeRequest(selectPage));
    await act(async () => Promise.resolve());
    emitOpen?.();
    expect(selectPage).toHaveBeenCalledWith('windows');
    h1.unmount();
    expect(stopFirst).toHaveBeenCalledTimes(1);

    // 卸载早于 listen resolve 时应立即释放返回的 unlisten。
    let resolveLate!: (fn: () => void) => void;
    const lateStop = vi.fn();
    appMocks.listen.mockReturnValueOnce(
      new Promise<() => void>((resolve) => {
        resolveLate = resolve;
      }),
    );
    const h2 = renderHook(() => useBindingNoticeRequest(selectPage));
    h2.unmount();
    await act(async () => {
      resolveLate(lateStop);
      await Promise.resolve();
    });
    expect(lateStop).toHaveBeenCalledTimes(1);

    // listen 失败时静默吞错不崩溃。
    appMocks.listen.mockRejectedValueOnce(new Error('bridge-error'));
    const h3 = renderHook(() => useBindingNoticeRequest(selectPage));
    await act(async () => Promise.resolve());
    h3.unmount();
  });
});
