/** @file 批次 8 回归单测（二）：8 域局部合并、快照深层 Schema 校验与 32MB 上限、IDB 同步抛错关闭连接及诚实四态。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ipc = vi.hoisted(() => ({
  invoke: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => ipc.invoke(...args),
  Channel: class {
    onmessage?: (event: unknown) => void;
  },
}));

import {
  MAX_SNAPSHOT_IMPORT_BYTES,
  SnapshotImportPane,
} from '../../src/features/account-read/components/SnapshotImportPane';
import { buildAccountCompareModel } from '../../src/features/account-read/model/account-compare-model';
import {
  configureArchiveLimit,
  loadArchiveLimit,
  saveArchive,
} from '../../src/features/account-read/services/archive-store';
import {
  cancelAppUpdateInstall,
  getAppUpdateSnapshot,
  hydrateAppUpdateState,
  resetAppUpdateStoreForTest,
} from '../../src/features/app-updater/store/app-update-store';
import { migrateSnapshotPayload } from '../../src/shared/adapters/snapshot-v1-migrator';
import { mergeScopedPlayerSnapshot } from '../../src/shared/stores/sync-queue-store';

describe('批次 8 H-17 / H-19 / L-11 / L-13 / L-10 数据与归档回归', () => {
  beforeEach(() => {
    localStorage.clear();
    ipc.invoke.mockReset();
    resetAppUpdateStoreForTest();
    Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
  });

  afterEach(() => {
    Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('H-17: mergeScopedPlayerSnapshot 精确合并 hunlings / cosmetics / captured_at 与分域诚实 errors', () => {
    const prev: Record<string, unknown> = {
      name: '晴明',
      heroes: [{ heroId: 1 }],
      hunlings: [{ uid: 'hl-old' }],
      achievements: [{ id: 1 }],
      badges: [{ id: 2 }],
      items: [{ id: 900002, amount: 100 }],
      captured_at: '2026-12-01T00:00:00Z',
      errors: { hunlings: '旧契灵超时', items: '资源未加载', souls: '旧御魂错误' },
    };
    const incoming: Record<string, unknown> = {
      heroes: [{ heroId: 2 }],
      hunlings: [{ uid: 'hl-new' }],
      souls: [],
      achievements: [{ id: 10 }],
      badges: [{ id: 20 }],
      captured_at: '2026-12-26T12:00:00Z',
      errors: { honors: '徽章未加载' },
    };
    const merged = mergeScopedPlayerSnapshot(prev, incoming, ['shikigami', 'souls', 'cosmetics']);
    expect(merged.hunlings).toEqual([{ uid: 'hl-new' }]);
    expect(merged.achievements).toEqual([{ id: 10 }]);
    expect(merged.badges).toEqual([{ id: 20 }]);
    expect(merged.items).toEqual([{ id: 900002, amount: 100 }]);
    expect(merged.captured_at).toBe('2026-12-26T12:00:00Z');
    expect(merged.errors).toEqual({ items: '资源未加载', honors: '徽章未加载' });
  });

  it('H-19 & L-13: 快照深层校验拦截坏集合、32MB 文件预检阻断且同步 transaction 抛错必调 db.close()', async () => {
    expect(() =>
      migrateSnapshotPayload({ schemaVersion: 2, snapshot: { souls: 'not-array' } }),
    ).toThrow('souls');
    expect(() =>
      migrateSnapshotPayload({ schemaVersion: 2, snapshot: { heroes: [null] } }),
    ).toThrow('heroes');
    expect(() => migrateSnapshotPayload({ schemaVersion: 2, snapshot: { level: 'NaN' } })).toThrow(
      'level',
    );

    const textSpy = vi.fn(async () => '{}');
    const hugeFile = new File(['x'], 'huge.json', { type: 'application/json' });
    Object.defineProperty(hugeFile, 'size', { value: MAX_SNAPSHOT_IMPORT_BYTES + 1 });
    Object.defineProperty(hugeFile, 'text', { value: textSpy });
    const { container } = render(<SnapshotImportPane onImportSnapshot={vi.fn()} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [hugeFile] } });
    expect(await screen.findByText(/超出 32 MB 安全上限/)).toBeTruthy();
    expect(textSpy).not.toHaveBeenCalled();

    const closeSpy = vi.fn();
    vi.stubGlobal('indexedDB', {
      open: () => {
        const req: Record<string, unknown> = { result: null };
        queueMicrotask(() => {
          req.result = {
            close: closeSpy,
            transaction: () => {
              throw new Error('InvalidStateError: closing');
            },
          };
          (req.onsuccess as (() => void) | undefined)?.();
        });
        return req;
      },
    });
    await expect(loadArchiveLimit()).rejects.toThrow('InvalidStateError');
    await expect(configureArchiveLimit(3)).rejects.toThrow('InvalidStateError');
    await expect(
      saveArchive({ id: '1', accountKey: '1:1', savedAt: '2026-12-26', snapshot: { name: 'a' } }),
    ).rejects.toThrow('InvalidStateError');
    expect(closeSpy).toHaveBeenCalledTimes(3);
  });

  it('L-11 & L-10: 对比模型优先尊重分域 errors、更新版本诚实四态且取消更新异常受控捕获', async () => {
    const compare = buildAccountCompareModel({
      '101': {
        name: 'A',
        souls: [],
        collected_hero_ids: [],
        errors: { souls: '御魂失败', collected_hero_ids: '图鉴失败' },
      },
      '102': { name: 'B', souls: [{ uid: 's1' }] },
    });
    const plus15Row = compare.rows.find((r) => r.metricLabel === '满级御魂 (+15)')!;
    const collectedRow = compare.rows.find((r) => r.metricLabel === '已收录式神种类')!;
    expect(plus15Row.valuesByAccount['101']).toEqual({ state: 'failed' });
    expect(plus15Row.valuesByAccount['102']).toEqual({ state: 'unread' });
    expect(collectedRow.valuesByAccount['101']).toEqual({ state: 'failed' });

    await hydrateAppUpdateState();
    expect(getAppUpdateSnapshot().versionStatus).toBe('unavailable');

    Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true });
    ipc.invoke.mockRejectedValueOnce(new Error('version-ipc-err'));
    await hydrateAppUpdateState();
    expect(getAppUpdateSnapshot().versionStatus).toBe('failed');

    ipc.invoke.mockRejectedValueOnce(new Error('cancel-ipc-err'));
    await expect(cancelAppUpdateInstall()).resolves.toBeUndefined();
    expect(getAppUpdateSnapshot().error).toContain('cancel-ipc-err');
  });
});
