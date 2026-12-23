/** @file 验证 W2.2 五份客户端全局真源、客户端日志器与快照迁移器。 */
import { renderHook, act } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  migrateSnapshotPayload,
  normalizeHonestNumber,
} from '../src/shared/adapters/snapshot-v1-migrator';
import {
  exportClientDiagnosticBundle,
  getClientCategoryLogger,
  installGlobalErrorHandlers,
  openClientLogsDirectory,
} from '../src/shared/logging/client-logger';
import {
  getAccountIndexSnapshot,
  updateAccountIndexState,
  useAccountIndexStore,
} from '../src/shared/stores/account-index-store';
import {
  APPEARANCE_STORAGE_KEY,
  LEGACY_THEME_STORAGE_KEY,
  getAllAvailableRecipes,
  getAppearanceSnapshot,
  resetAppearanceToSystemDefault,
  syncAppearanceFromStorage,
  updateAppearanceState,
  useAppearanceStore,
} from '../src/shared/stores/appearance-store';
import {
  mergeScopedPlayerSnapshot,
  updateSyncQueueState,
  useSyncQueueStore,
} from '../src/shared/stores/sync-queue-store';
import {
  dispatchClientIntent,
  subscribeClientIntent,
} from '../src/shared/stores/window-intent-bus';
import {
  getWorkloadSnapshot,
  updateWorkloadState,
  useWorkloadStore,
} from '../src/shared/stores/workload-store';

describe('W2.2 全局状态真源与外部数据适配器', () => {
  beforeEach(() => {
    localStorage.clear();
    syncAppearanceFromStorage();
    resetAppearanceToSystemDefault();
    updateWorkloadState({
      multiLaunching: false,
      calculatingSouls: false,
      windowHidden: false,
    });
  });

  it('appearanceStore 支持旧主题迁移、存储事件同步及一键还原系统科技钴蓝', () => {
    localStorage.removeItem(APPEARANCE_STORAGE_KEY);
    localStorage.setItem(LEGACY_THEME_STORAGE_KEY, 'phoenix');
    syncAppearanceFromStorage();
    expect(getAppearanceSnapshot().recipeId).toBe('phoenix');

    const hook = renderHook(() => useAppearanceStore());
    expect(hook.result.current.recipeId).toBe('phoenix');
    expect(getAllAvailableRecipes().length).toBeGreaterThanOrEqual(7);

    act(() => {
      updateAppearanceState({ style: 'journal', recipeId: 'fox', neutralSurface: 'washi' }, false);
    });
    expect(hook.result.current.style).toBe('journal');
    expect(localStorage.getItem(LEGACY_THEME_STORAGE_KEY)).toBe('fox');

    localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ style: 'vault' }));
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: APPEARANCE_STORAGE_KEY }));
    });
    expect(hook.result.current.style).toBe('obsidian');

    localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ style: 'zen' }));
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: APPEARANCE_STORAGE_KEY }));
    });
    expect(hook.result.current.style).toBe('glass');

    localStorage.setItem(APPEARANCE_STORAGE_KEY, '{bad-json');
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: APPEARANCE_STORAGE_KEY }));
    });
    expect(hook.result.current.style).toBe('glass');

    act(() => {
      resetAppearanceToSystemDefault();
    });
    expect(hook.result.current.recipeId).toBe('system');
    hook.unmount();
  });

  it('syncQueueStore 与 mergeScopedPlayerSnapshot 精确执行按域局部合并', () => {
    const syncHook = renderHook(() => useSyncQueueStore());
    act(() => {
      updateSyncQueueState({ status: 'syncing', activeScopes: ['souls'] });
    });
    expect(syncHook.result.current.status).toBe('syncing');
    syncHook.unmount();

    const prev = {
      player: { name: '朝月' },
      heroes: ['不知火', '天照'],
      souls: ['旧招财'],
      currencies: { jade: 12000 },
      updatedAt: '2026-12-01T00:00:00Z',
    };
    const nextPartial = {
      player: { name: '不应覆盖' },
      heroes: [],
      souls: ['新招财', '新海月'],
      currencies: { jade: 0 },
      updatedAt: '2026-12-04T08:00:00Z',
    };

    const merged = mergeScopedPlayerSnapshot(prev, nextPartial, ['souls']);
    expect(merged.souls).toEqual(['新招财', '新海月']);
    expect(merged.heroes).toEqual(['不知火', '天照']);
    expect(merged.currencies).toEqual({ jade: 12000 });
    expect(mergeScopedPlayerSnapshot(null, nextPartial, ['souls'])).toEqual(nextPartial);
  });

  it('workloadStore、accountIndexStore、windowIntentBus 与 clientLogger 协同工作', async () => {
    const wlHook = renderHook(() => useWorkloadStore());
    const accHook = renderHook(() => useAccountIndexStore());

    act(() => {
      updateWorkloadState({ calculatingSouls: true });
      document.dispatchEvent(new Event('visibilitychange'));
      updateAccountIndexState({ activeAccountKey: 'acc-1', starredAccountKey: 'acc-1' });
    });
    expect(wlHook.result.current.pauseAmbientEffects).toBe(true);
    expect(getWorkloadSnapshot().calculatingSouls).toBe(true);
    expect(accHook.result.current.starredAccountKey).toBe('acc-1');
    expect(getAccountIndexSnapshot().activeAccountKey).toBe('acc-1');

    const received: string[] = [];
    const unsubscribe = subscribeClientIntent((intent) => {
      if (intent.type === 'navigate-page') received.push(intent.pageId);
    });
    dispatchClientIntent({ type: 'navigate-page', pageId: 'settings' }, true);
    unsubscribe();
    expect(received).toEqual(['settings']);

    installGlobalErrorHandlers();
    getClientCategoryLogger('ui').info('测试客户端分类日志');
    window.dispatchEvent(
      new ErrorEvent('error', { message: '模拟异常', filename: 'a.ts', lineno: 1 }),
    );
    expect(await openClientLogsDirectory()).toBe('');
    expect(await exportClientDiagnosticBundle()).toBe('');

    wlHook.unmount();
    accHook.unmount();
  });

  it('snapshotV1Migrator 严守四态诚实数值与版本迁移', () => {
    expect(normalizeHonestNumber(0)).toBe(0);
    expect(normalizeHonestNumber(null)).toBeNull();
    expect(normalizeHonestNumber('bad')).toBeNull();
    expect(() => migrateSnapshotPayload(null)).toThrow();
    expect(() => migrateSnapshotPayload({ foo: 1 })).toThrow();

    const migratedV1 = migrateSnapshotPayload({
      player: { id: '1001' },
      currencies: { amulet: 0, jade: null },
    });
    expect(migratedV1.migratedFromVersion).toBe(1);
    expect(migratedV1.snapshot.currencies).toEqual({ amulet: 0, jade: null });

    const migratedV2 = migrateSnapshotPayload({
      schemaVersion: 2,
      scopes: ['souls'],
      snapshot: { souls: [] },
    });
    expect(migratedV2.migratedFromVersion).toBe(2);
    expect(migratedV2.scopes).toEqual(['souls']);
  });
});
