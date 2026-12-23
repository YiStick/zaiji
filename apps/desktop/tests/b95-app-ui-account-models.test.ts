/** @file 覆盖账号读取领域的皮肤碎片、碎片命名、快照对比、批量进度、御魂筛选与存储异常分支。 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { compareSnapshots } from '../src/features/account-read/model/archive-comparison';
import { nameFragmentItems } from '../src/features/account-read/model/name-fragment-items';
import { readBatch } from '../src/features/account-read/model/read-batch';
import { buildSkinFragments } from '../src/features/account-read/model/skin-fragments';
import { matchesSoulAttribute } from '../src/features/account-read/model/soul-attribute-filter';
import { describeAccountReaderError } from '../src/features/account-read/services/account-reader';
import {
  configureArchiveLimit,
  deleteArchives,
  saveArchive,
} from '../src/features/account-read/services/archive-store';
import { appearanceCatalog } from '../src/features/appearance/catalog';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('账号读取模型与存储异常分支', () => {
  it('buildSkinFragments 覆盖已核对皮肤碎片匹配、数量过滤、排序与空值', () => {
    const skinEntries = appearanceCatalog.filter((entry) => entry.kind === 'skin').slice(0, 2);
    expect(skinEntries.length).toBe(2);
    const result = buildSkinFragments([
      { id: 1, name: `${skinEntries[0].name}（碎片）`, amount: 3 },
      { id: 2, name: `${skinEntries[1].name}(碎片)`, amount: 12 },
      { id: 3, name: `${skinEntries[0].name}（碎片）`, amount: 0 },
      { id: 4, name: '无关道具（碎片）', amount: 9 },
    ]);
    expect(result).toHaveLength(2);
    expect(result![0].amount).toBe(12);
    expect(result![0].name).toBe(skinEntries[1].name);
    expect(buildSkinFragments(null)).toBeUndefined();
  });

  it('nameFragmentItems 覆盖缺式神资料跳过、重复编号置空、保留原名与空列表', () => {
    const named = nameFragmentItems(
      [
        { id: 101, amount: 5 },
        { id: 102, amount: 2, name: '已有名称' },
        { id: 999, amount: 1 },
      ],
      [
        { heroId: 1, shardId: 101, bookId: 201, required: 50 },
        { heroId: 2, shardId: 101, bookId: 202, required: 50 },
        { heroId: 3, shardId: 301, bookId: 302, required: 50 },
      ],
      { '1': { name: '玉藻前' }, '2': { name: '大天狗' } },
    );
    expect(named![0].name).toBeNull();
    expect(named![1].name).toBe('已有名称');
    expect(named![2].name).toBeNull();
  });

  it('compareSnapshots、readBatch、matchesSoulAttributeFilter 与 formatReadError 边界', async () => {
    const diff = compareSnapshots(
      { name: '旧', errors: { souls: 'err', realm_cards: 'err' } },
      { name: '新', signTotal: 100, realm_cards: [{ uid: '1', itemId: 200001 }] },
    );
    expect(diff.length).toBeGreaterThan(0);

    const updates: number[] = [];
    const summary = await readBatch<string>(
      [100],
      async () => [
        { pid: 999, state: 'reading' },
        { pid: 100, state: 'success', data: 'ok' },
        { pid: 100, state: 'reading' },
      ],
      async (handler) => {
        handler({ pid: 999, state: 'reading' });
        handler({ pid: 100, state: 'success', data: 'ok' });
        handler({ pid: 100, state: 'reading' });
        return () => {};
      },
      (progress) => updates.push(progress.completed),
    );
    expect(summary.completed).toBe(1);
    expect(updates).toEqual([1]);

    expect(matchesSoulAttribute({ suitId: 300010, name: '未知套装' } as never, 'boss')).toBe(false);
    expect(matchesSoulAttribute({ suitId: 999999, name: '荒骷髅' } as never, 'boss')).toBe(true);
    expect(describeAccountReaderError(new TypeError('no bridge'), 'desktop')).toContain(
      '请在崽记桌面客户端中',
    );
    expect(describeAccountReaderError('纯文本错误', 'desktop')).toBe('纯文本错误');
    expect(describeAccountReaderError(new Error('对象错误'), 'desktop')).toBe('对象错误');
  });

  it('archive-store 覆盖 onupgradeneeded 建索引/配置表与 transaction.onerror/onabort 分支', async () => {
    const createIndex = vi.fn();
    const createObjectStore = vi.fn(() => ({
      indexNames: { contains: () => false },
      createIndex,
    }));
    const close = vi.fn();
    vi.stubGlobal('indexedDB', {
      open: () => {
        const req: {
          onupgradeneeded?: () => void;
          onsuccess?: () => void;
          result?: unknown;
          transaction?: unknown;
        } = {};
        const db = {
          objectStoreNames: { contains: (name: string) => name === 'snapshots' },
          createObjectStore,
          transaction: () => {
            const tx: {
              objectStore: () => {
                put: () => Record<string, unknown>;
                delete: () => Record<string, unknown>;
                get: () => Record<string, unknown>;
                getAll: () => Record<string, unknown>;
              };
              onerror?: () => void;
              onabort?: () => void;
              error?: Error;
            } = {
              error: new Error('archive-tx-err'),
              objectStore: () => {
                const fail = () => {
                  queueMicrotask(() => {
                    tx.onerror?.();
                    tx.onabort?.();
                  });
                  return {};
                };
                return { put: fail, delete: fail, get: fail, getAll: fail };
              },
            };
            return tx;
          },
          close,
        };
        req.result = db;
        req.transaction = {
          objectStore: () => ({ indexNames: { contains: () => false }, createIndex }),
        };
        queueMicrotask(() => {
          req.onupgradeneeded?.();
          req.onsuccess?.();
        });
        return req;
      },
    });

    await expect(
      saveArchive({
        id: 'a1',
        accountKey: '1:1',
        savedAt: '2026-12-01T00:00:00Z',
        snapshot: { name: '晴明' },
      }),
    ).rejects.toThrow(/archive-tx-err/);
    await expect(configureArchiveLimit(5)).rejects.toThrow(/archive-tx-err/);
    await expect(deleteArchives(['a1'])).rejects.toThrow(/archive-tx-err/);
    expect(createIndex).toHaveBeenCalled();
    expect(createObjectStore).toHaveBeenCalledWith('settings');
  });
});
