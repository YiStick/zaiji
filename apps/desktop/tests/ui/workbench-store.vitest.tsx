/** @file 使用真实 IndexedDB 事务验证任务持久化与角色隔离，不连接游戏。 */
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  loadTaskProgress,
  saveTaskProgress,
} from '../../src/features/workbench/services/progress-store';
import {
  currentTaskProgress,
  toggleTaskProgress,
} from '../../src/features/workbench/model/task-progress';

beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()));
afterEach(() => vi.unstubAllGlobals());

it('提交后重新读取可以恢复，不同角色不会共用完成状态', async () => {
  /** progress 只属于角色甲；同名的另一编号仍必须保持空状态。 */
  const progress = toggleTaskProgress(
    currentTaskProgress(null, '2026-11-10'),
    '2026-11-10',
    'foster',
  );
  expect(await loadTaskProgress('1:100')).toBeNull();
  await saveTaskProgress('1:100', progress);
  expect(await loadTaskProgress('1:100')).toEqual(progress);
  expect(await loadTaskProgress('1:200')).toBeNull();
});

it('拒绝缺失身份，失败时不创建可被其他角色误用的默认记录', async () => {
  await expect(saveTaskProgress('', currentTaskProgress(null, '2026-11-10'))).rejects.toThrow(
    '缺少角色身份',
  );
  expect(await loadTaskProgress('1:100')).toBeNull();
});
