/** @file PR-03 正反双极与冷启动往返回归测试（档案存储、坏档隔离与导入槽位篇）。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountArchive20Toolbar } from '../../src/features/account-read/components/AccountArchive20Toolbar';
import {
  configureArchiveLimit,
  exportCorruptedArchivesJson,
  getCorruptedArchives,
  loadArchives,
  saveArchive,
} from '../../src/features/account-read/services/archive-store';
import { validateSnapshotFields } from '../../src/shared/adapters/snapshot-schema-validator';
import type { AccountSnapshot } from '../../src/shared/types/account-types';
import {
  REAL_MACHINE_FULL_SNAPSHOT_FIXTURE,
  REAL_MACHINE_LEGACY_NUMERIC_CALENDAR_ID_SAMPLE,
  REAL_MACHINE_UNEQUIPPED_FRAME_PROFILE_DELTA,
} from '../fixtures/real-machine/player-snapshots';
import { simulateColdRestart } from '../helpers/simulate-cold-restart';

async function injectRawIdbEntry(entry: unknown): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const openReq = indexedDB.open('yys-helper-archives', 2);
    openReq.onsuccess = () => {
      const db = openReq.result;
      const tx = db.transaction('snapshots', 'readwrite');
      tx.objectStore('snapshots').put(entry);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error);
    };
  });
}

beforeEach(async () => {
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase('yys-helper-archives');
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
  await loadArchives();
});

describe('PR-03 — 实机存档恢复、坏档零删档配额隔离与导入槽位回归测试', () => {
  it('[冷启动往返 + 配额安全] H-01: 实机整数 rarity 无损恢复，坏档在 configureArchiveLimit 与 saveArchive 下不抛错、不被静默删除且安全导出 BigInt', async () => {
    const realSnap = structuredClone(
      REAL_MACHINE_FULL_SNAPSHOT_FIXTURE,
    ) as unknown as AccountSnapshot;
    await saveArchive({
      id: 'arc-real-1',
      accountKey: '10001:8899001',
      savedAt: '2026-12-27T12:00:00.000Z',
      snapshot: realSnap,
    });
    expect(() =>
      validateSnapshotFields({
        ...REAL_MACHINE_UNEQUIPPED_FRAME_PROFILE_DELTA,
        activity_calendar: structuredClone(REAL_MACHINE_LEGACY_NUMERIC_CALENDAR_ID_SAMPLE),
      }),
    ).not.toThrow();
    await expect(
      saveArchive({
        id: '   ',
        accountKey: '10001:8899001',
        savedAt: '2026-12-27T12:05:00.000Z',
        snapshot: realSnap,
      }),
    ).rejects.toThrow(/非空白/);
    await expect(
      saveArchive({
        id: 'arc-bad-write',
        accountKey: '10001:8899001',
        savedAt: '2026-12-27T12:05:00.000Z',
        snapshot: { heroes: [{ heroId: 1, rarity: { bad: true } }] } as unknown as AccountSnapshot,
      }),
    ).rejects.toThrow(/rarity/);

    // 注入缺少 savedAt 且携带 BigInt 的历史坏档，验证配额裁剪既不崩溃也不误删坏档。
    await injectRawIdbEntry({ id: 'corrupt-no-date', accountKey: '10001:8899001', big: 42n });
    await configureArchiveLimit(1);
    await saveArchive({
      id: 'arc-real-2',
      accountKey: '10001:8899001',
      savedAt: '2026-12-27T13:00:00.000Z',
      snapshot: realSnap,
    });

    await simulateColdRestart();
    const restored = await loadArchives();
    expect(restored.map((r) => r.id)).toEqual(['arc-real-2']);
    expect(restored[0]!.snapshot.heroes?.[0]?.rarity).toBe(6);
    expect(getCorruptedArchives()).toHaveLength(1);
    expect(getCorruptedArchives()[0]!.rawId).toBe('corrupt-no-date');
    expect(exportCorruptedArchivesJson()).toContain('42n');
  });

  it('[独立隔离 + 正反双测] H-16: 初始无坏档不渲染横幅，注入坏档后显式告警；导入新角色分配 -2 槽位、导入同角色在线 PID 同步 storeSnapshot', async () => {
    expect(getCorruptedArchives()).toHaveLength(0);
    const [storeSnapshot, selectAccount, selectHistory] = [vi.fn(), vi.fn(), vi.fn()];
    const save = vi.fn().mockResolvedValue(true);
    const existingOffline: AccountSnapshot = { name: '角色甲', server_id: 10001, short_id: 111 };
    const existingOnline: AccountSnapshot = { name: '在线乙', server_id: 10001, short_id: 222 };
    const mockAccount = {
      activePid: -1,
      busy: false,
      data: existingOffline,
      historyView: null,
      archive: { error: '', save },
      storeSnapshot,
      selectAccount,
      selectHistory,
      selectLatest: vi.fn(),
    } as unknown as Parameters<typeof AccountArchive20Toolbar>[0]['account'];

    const { rerender } = render(
      <AccountArchive20Toolbar
        account={mockAccount}
        snapshots={{ '-1': existingOffline, '12345': existingOnline }}
        onDetectClients={() => {}}
      />,
    );
    expect(screen.queryByText(/原位保留在本地存储并安全隔离/)).toBeNull();

    await injectRawIdbEntry({ id: 'corrupt-banner-1', accountKey: '10001:999', snapshot: 'bad' });
    await loadArchives();
    rerender(
      <AccountArchive20Toolbar
        account={mockAccount}
        snapshots={{ '-1': existingOffline, '12345': existingOnline }}
        onDetectClients={() => {}}
      />,
    );
    expect(screen.getByText(/原位保留在本地存储并安全隔离/)).toBeTruthy();

    fireEvent.click(screen.getByText('快照导入 / 导出'));
    fireEvent.click(screen.getByText('导入快照 JSON'));
    const importedNew: AccountSnapshot = {
      ...(structuredClone(REAL_MACHINE_FULL_SNAPSHOT_FIXTURE) as unknown as AccountSnapshot),
      name: '新导入丙',
      server_id: 10002,
      short_id: 333,
    };
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [new File([JSON.stringify(importedNew)], 'new.json')] },
    });
    await waitFor(() => expect(screen.getByText('确认导入')).toBeTruthy());
    fireEvent.click(screen.getByText('确认导入'));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(storeSnapshot).toHaveBeenCalledWith(
      -2,
      expect.objectContaining({ short_id: 333 }),
      false,
    );
    expect(selectAccount).toHaveBeenCalledWith(-2);

    // 再次导入匹配在线角色乙（10001:222）的快照，验证直接更新会话槽位 12345 并选中。
    const importedOnline: AccountSnapshot = { ...importedNew, server_id: 10001, short_id: 222 };
    fireEvent.change(fileInput, {
      target: { files: [new File([JSON.stringify(importedOnline)], 'online.json')] },
    });
    await waitFor(() => expect(screen.getByText('确认导入')).toBeTruthy());
    fireEvent.click(screen.getByText('确认导入'));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(storeSnapshot).toHaveBeenCalledWith(
      12345,
      expect.objectContaining({ short_id: 222 }),
      false,
    );
    expect(selectAccount).toHaveBeenCalledWith(12345);
    expect(selectHistory).not.toHaveBeenCalled();
  });
});
