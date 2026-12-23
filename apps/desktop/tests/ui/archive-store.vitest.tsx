/** @file 验证本地快照数据库的持久化和按角色独立保留。 */
import { beforeEach, describe, expect, it } from 'vitest';
import type { ArchiveRecord } from '../../src/features/account-read/model/archive-model';
import {
  configureArchiveLimit,
  deleteArchives,
  loadArchiveLimit,
  loadArchives,
  saveArchive,
} from '../../src/features/account-read/services/archive-store';

/**
 * 创建不含真实账号信息的测试快照。
 * @param id 记录编号。
 * @param accountKey 角色身份。
 * @param day 用于排序的日期。
 * @returns 一份测试记录。
 */
function record(id: string, accountKey: string, day: string): ArchiveRecord {
  return { id, accountKey, savedAt: `2026-01-${day}T00:00:00Z`, snapshot: { name: id } };
}

describe('本地快照数据库', () => {
  beforeEach(async () => {
    await new Promise<void>((resolve, reject) => {
      /** request 清空测试专用的内存数据库。 */
      const request = indexedDB.deleteDatabase('yys-helper-archives');
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  });

  it('默认不限，保存并读取完整快照', async () => {
    expect(await loadArchiveLimit()).toBeNull();
    await saveArchive(record('a1', 'a', '01'));
    expect(await loadArchives()).toEqual([record('a1', 'a', '01')]);
    await deleteArchives([]);
    expect(await loadArchives()).toHaveLength(1);
  });

  it('缩小上限和随后保存均只淘汰同角色旧快照', async () => {
    await saveArchive(record('a1', 'a', '01'));
    await saveArchive(record('a2', 'a', '02'));
    await saveArchive(record('b1', 'b', '01'));
    expect(await configureArchiveLimit(1)).toEqual(['a1']);
    expect(await loadArchiveLimit()).toBe(1);
    expect(await saveArchive(record('a3', 'a', '03'))).toEqual(['a2']);
    expect((await loadArchives()).map((item) => item.id).sort()).toEqual(['a3', 'b1']);
    await deleteArchives(['a3', 'b1']);
    expect(await loadArchives()).toEqual([]);
  });

  it('非法上限不会改变已经保存的数据和设置', async () => {
    await saveArchive(record('a1', 'a', '01'));
    await expect(configureArchiveLimit(0)).rejects.toThrow('正整数');
    expect(await loadArchiveLimit()).toBeNull();
    expect(await loadArchives()).toHaveLength(1);
  });
});
