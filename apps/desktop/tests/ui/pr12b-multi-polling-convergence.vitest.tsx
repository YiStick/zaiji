/** @file 验证 M-15：常驻多开页隐藏态暂停全部 3 组轮询、重入自愈、在途取消不污染缓存及 RetainedPages 保活期事件同步。 */
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RetainedPages } from '../../src/app/RetainedPages';
import type { AccountReadState } from '../../src/features/account-read/overview';
import { MultiLaunchPage } from '../../src/features/multi-launch/MultiLaunchPage';
import type { useMultiAccounts } from '../../src/features/multi-launch/hooks/useMultiAccounts';
import { usePresetRuntime } from '../../src/features/multi-launch/hooks/usePresetRuntime';
import type { MultiAccount } from '../../src/features/multi-launch/model/multi-account-types';
import {
  collectAuthoritativePresetProfiles,
  resetLaunchedWindowTitles,
  syncPolledWindowTitle,
} from '../../src/features/multi-launch/services/launched-preset-titles';
import { readPresetsStore } from '../../src/features/multi-launch/services/preset-store';
import { storageKey } from '../../src/features/multi-launch/services/window-config';
import { monitorPrimary, seedTwoPresets, sharedWinId } from './multi-preset-title-fixture';

const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));

/** 统计指定原生 IPC 命令的调用次数。 */
function countCmd(command: string): number {
  return bridge.invoke.mock.calls.filter(([cmd]) => cmd === command).length;
}

describe('M-15 常驻多开页隐藏态零空转轮询、在途取消防污染与跨页单一窗口标题收敛', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    localStorage.clear();
    resetLaunchedWindowTitles();
    bridge.invoke.mockReset();
    bridge.invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'list_multi_accounts') return [];
      if (cmd === 'list_layout_monitors') return [monitorPrimary];
      if (cmd === 'instance_status') return { pid: 8801, running: true, recovered: true };
      if (cmd === 'list_instance_geometries') {
        return [{ id: sharedWinId, x: 0, y: 0, width: 960, height: 540 }];
      }
      if (cmd === 'audio_status') return { error: null, route_mismatches: 0 };
      return true;
    });
  });

  afterEach(() => {
    resetLaunchedWindowTitles();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('MultiLaunchPage 隐藏态暂停全部 3 组轮询，切回前台自动收起声音弹框（audio_status=0）并重验一次窗口标题自愈', async () => {
    seedTwoPresets(true);
    const view = render(<MultiLaunchPage active />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(countCmd('instance_status')).toBeGreaterThan(0);
    expect(countCmd('list_instance_geometries')).toBeGreaterThan(0);
    expect(countCmd('configure_audio')).toBe(1);
    expect(countCmd('audio_status')).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: '声音与画面设置' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(countCmd('audio_status')).toBe(1);

    // 切离多开页（active=false）：三组后台轮询全部清零不空转，且清空 syncedTitles 防隐藏期漂移锁死。
    view.rerender(<MultiLaunchPage active={false} />);
    await act(async () => {
      await Promise.resolve();
    });
    bridge.invoke.mockClear();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(countCmd('instance_status')).toBe(0);
    expect(countCmd('list_instance_geometries')).toBe(0);
    expect(countCmd('audio_status')).toBe(0);

    // 切回多开页（active=true）：弹框已收起不误启 audio_status，实例/几何恢复且首轮重验一次标题后不再重复下发。
    view.rerender(<MultiLaunchPage active />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6500);
    });
    expect(countCmd('instance_status')).toBeGreaterThan(0);
    expect(countCmd('list_instance_geometries')).toBeGreaterThan(0);
    expect(countCmd('audio_status')).toBe(0);
    expect(countCmd('set_instance_title')).toBe(1);
    view.unmount();
  });

  it('恢复实例在隐藏多开页与工作台间收敛唯一标题，已取消在途请求不污染 syncedTitles，且 RetainedPages 保活期继续同步角色改名', async () => {
    seedTwoPresets(true);
    const store = readPresetsStore();
    expect(
      collectAuthoritativePresetProfiles(store.presets, store.activeId)[0]?.profile.title,
    ).toBe('方案二日常挂机');
    const hiddenMulti = render(<MultiLaunchPage active={false} />);
    const workbench = renderHook(() => usePresetRuntime(store.presets, []));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6500);
    });
    expect(bridge.invoke.mock.calls.filter(([cmd]) => cmd === 'set_instance_title')).toEqual([
      ['set_instance_title', { id: sharedWinId, title: '方案二日常挂机' }],
    ]);
    workbench.unmount();
    hiddenMulti.unmount();

    // 正向阻断：set_instance_title 悬停期间代次失效（isCurrent -> false）迟到结算绝不写入 syncedTitles。
    let current = true;
    let releaseTitle!: (v: boolean) => void;
    bridge.invoke.mockImplementationOnce(
      () => new Promise<boolean>((res) => void (releaseTitle = res)),
    );
    const synced = new Map<string, string>();
    const pendingSync = syncPolledWindowTitle(
      synced,
      store.presets[1].profiles[0],
      0,
      [],
      8801,
      () => current,
    );
    current = false;
    releaseTitle(true);
    await pendingSync;
    expect(synced.size).toBe(0);

    // RetainedPages 真实链路：先访问 windows 使多开页常驻保活，再切到 reading 页更新角色昵称，事件驱动仍同步自动标题。
    vi.useRealTimers();
    localStorage.clear();
    const autoWinId = '77777777-7777-4777-8777-777777777777';
    const accId = '88888888-8888-4888-8888-888888888888';
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        root: 'D:\\Onmyoji',
        profiles: [{ id: autoWinId, accountId: accId, title: '阴阳师 01' }],
      }),
    );
    const role = { name: '旧名', server_id: 10017, short_id: 1001, old_server_id: 10022 };
    const baseAccount: MultiAccount = {
      id: accId,
      label: '初号',
      role,
      running: true,
      window_id: autoWinId,
    };
    const makeController = (accounts: MultiAccount[]) =>
      ({ accounts, error: '', refresh: vi.fn(async () => {}) }) as unknown as ReturnType<
        typeof useMultiAccounts
      >;
    const emptyRead = {} as AccountReadState;
    const retained = render(
      <RetainedPages
        section="windows"
        account={emptyRead}
        knownRoles={[]}
        multiAccounts={makeController([baseAccount])}
        onReading={vi.fn()}
      />,
    );
    bridge.invoke.mockClear();
    const renamed: MultiAccount = { ...baseAccount, role: { ...role, name: '新名' } };
    retained.rerender(
      <RetainedPages
        section="reading"
        account={emptyRead}
        knownRoles={[]}
        multiAccounts={makeController([renamed])}
        onReading={vi.fn()}
      />,
    );
    await waitFor(() =>
      expect(bridge.invoke).toHaveBeenCalledWith('set_instance_title', {
        id: autoWinId,
        title: '新名-追月逐兔',
      }),
    );
    retained.unmount();
  });
});
