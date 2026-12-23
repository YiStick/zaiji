/** @file 验证恢复、替换、删除快照时的角色隔离和默认角色选择规则。 */
import { expect, it } from 'vitest';
import type { AccountSnapshots } from '../src/features/account-read/model/account-snapshots';
import {
  latestSnapshotPid,
  preferredSnapshotPid,
  removeAccountSnapshots,
  replaceAccountSnapshot,
  resolveBatchFocusPid,
  restoreAccountSnapshots,
  sortSnapshotEntries,
} from '../src/features/account-read/model/account-snapshots';
import type { ArchiveRecord } from '../src/features/account-read/model/archive-model';

it('按保存时间恢复每个角色的最新档案，并保留已在会话中的角色', () => {
  /** current 是已读取角色；records 故意倒序，不能依赖数据库返回顺序。 */
  const current = { 10: { server_id: 1, short_id: 1, name: '本次读取' } };
  const records: ArchiveRecord[] = [
    {
      id: 'b-new',
      accountKey: '1:2',
      savedAt: '2026-01-03',
      snapshot: { server_id: 1, short_id: 2, name: '乙最新' },
    },
    {
      id: 'a',
      accountKey: '1:1',
      savedAt: '2026-01-01',
      snapshot: { server_id: 1, short_id: 1, name: '甲历史' },
    },
    {
      id: 'b-old',
      accountKey: '1:2',
      savedAt: '2026-01-02',
      snapshot: { server_id: 1, short_id: 2, name: '乙旧' },
    },
  ];
  /** restored 是新集合，输入快照和历史列表都应保持原状。 */
  const restored = restoreAccountSnapshots(current, records);
  expect(restored).toEqual({ ...current, [-1]: records[0].snapshot });
  expect(current).toEqual({ 10: { server_id: 1, short_id: 1, name: '本次读取' } });
  expect(records.map((record) => record.id)).toEqual(['b-new', 'a', 'b-old']);
});

it('恢复时跳过已有负编号，不覆盖不同角色的会话快照', () => {
  /** current 占用了第一个档案编号；恢复的新角色必须取得另一个编号。 */
  const current = { [-1]: { server_id: 1, short_id: 1, name: '已有角色' } };
  const record = {
    id: 'b',
    accountKey: '1:2',
    savedAt: '2026-01-01',
    snapshot: { server_id: 1, short_id: 2 },
  };
  expect(restoreAccountSnapshots(current, [record])).toEqual({ ...current, [-2]: record.snapshot });
});

it('重读同一角色时去除旧编号，不按同名或相同角色编号合并其他区服', () => {
  /** current 包含同角色旧档案、其他区服同名角色和身份不明角色。 */
  const current: AccountSnapshots = {
    [-1]: { server_id: 1, short_id: 1, name: '同名' },
    20: { server_id: 2, short_id: 1, name: '同名' },
    30: { name: '未核实' },
  };
  const snapshot = { server_id: 1, short_id: 1, name: '新读取' };
  const replaced = replaceAccountSnapshot(current, 10, snapshot);
  expect(replaced).toEqual({ 10: snapshot, 20: current[20], 30: current[30] });
  expect(current[-1]).toBeTruthy();
  expect(replaceAccountSnapshot(replaced, 40, { name: '另一个未核实' })[30]).toBe(current[30]);
});

it('删除同角色重复条目，缺失身份时只删除明确选中的内部编号', () => {
  /** snapshots 包含重复角色与两个身份未知的条目，未知身份不能相互匹配。 */
  const snapshots = {
    [-1]: { server_id: 1, short_id: 1 },
    10: { server_id: 1, short_id: 1 },
    20: { server_id: 2, short_id: 1 },
    30: { name: '未知甲' },
    40: { name: '未知乙' },
  };
  expect(removeAccountSnapshots(snapshots, 10, '1:1')).toEqual({
    20: snapshots[20],
    30: snapshots[30],
    40: snapshots[40],
  });
  expect(removeAccountSnapshots(snapshots, 30, null)[40]).toBe(snapshots[40]);
  expect(snapshots[10]).toBeTruthy();
});

it('最近角色选择保留相同时间的顺序，并兼容缺失、非法和负时间戳', () => {
  expect(latestSnapshotPid({})).toBeNull();
  expect(latestSnapshotPid({ 10: {}, 20: { captured_at: 'invalid' } })).toBe(10);
  expect(
    latestSnapshotPid({ 10: { captured_at: '2026-01-01' }, 20: { captured_at: '2026-01-02' } }),
  ).toBe(20);
  expect(
    latestSnapshotPid({ [-1]: { captured_at: '2026-01-02' }, [-2]: { captured_at: '2026-01-02' } }),
  ).toBe(-1);
  expect(
    latestSnapshotPid({ 10: { captured_at: '1960-01-01' }, 20: { captured_at: '1965-01-01' } }),
  ).toBe(20);
});

it('主玩号优先选择在命中时优先返回主玩号，未设或缺失时回退最近读取角色', () => {
  /** snapshots 中角色乙更新更晚，但角色甲被设为主玩号。 */
  const snapshots: AccountSnapshots = {
    [-1]: { server_id: 1, short_id: 101, name: '大号', captured_at: '2026-01-01T00:00:00Z' },
    [-2]: { server_id: 1, short_id: 102, name: '小号', captured_at: '2026-01-05T00:00:00Z' },
  };
  expect(preferredSnapshotPid(snapshots, '1:101')).toBe(-1);
  expect(preferredSnapshotPid(snapshots, null)).toBe(-2);
  expect(preferredSnapshotPid(snapshots, '1:999')).toBe(-2);
  expect(preferredSnapshotPid({}, '1:101')).toBeNull();
});

it('快照排序将主玩号置顶排第一位，其余角色严格维持原有顺序', () => {
  /** snapshots 包含三个角色与一个无编号角色，设第二个为主玩号后仅它提前。 */
  const snapshots: AccountSnapshots = {
    10: { server_id: 1, short_id: 1, name: '角色一' },
    20: { server_id: 1, short_id: 2, name: '主玩大号' },
    30: { server_id: 1, short_id: 3, name: '角色三' },
    40: { name: '无编号角色' },
  };
  expect(sortSnapshotEntries(snapshots, '1:2').map(([pid]) => Number(pid))).toEqual([
    20, 10, 30, 40,
  ]);
  expect(sortSnapshotEntries(snapshots, null).map(([pid]) => Number(pid))).toEqual([
    10, 20, 30, 40,
  ]);
  expect(sortSnapshotEntries(snapshots, '1:999').map(([pid]) => Number(pid))).toEqual([
    10, 20, 30, 40,
  ]);
});

it('批量读取聚焦优先命中主玩号，但用户已手动切到小号查看时绝不强制抢回焦点', () => {
  /** batchResults 中小号先完成、主玩号后完成，用于检验首次与手动切走两种路径。 */
  const alt = { pid: 10, snapshot: { server_id: 1, short_id: 102, name: '小号' } };
  const main = { pid: 20, snapshot: { server_id: 1, short_id: 101, name: '大号' } };
  expect(
    resolveBatchFocusPid({
      batchResults: [],
      firstSuccess: null,
      primaryAccountKey: '1:101',
      activePid: null,
      activeAccountKey: null,
      hasManualSelection: false,
    }),
  ).toBeNull();
  /** 首次读取或未手动切走时优先聚焦主玩号（pid 20）而非首个成功的小号（pid 10）。 */
  expect(
    resolveBatchFocusPid({
      batchResults: [alt, main],
      firstSuccess: 10,
      primaryAccountKey: '1:101',
      activePid: null,
      activeAccountKey: null,
      hasManualSelection: false,
    }),
  ).toBe(20);
  /** 用户已手动切到小号查看，批量包含大小号时保持在小号并跟随新 PID。 */
  expect(
    resolveBatchFocusPid({
      batchResults: [alt, main],
      firstSuccess: 10,
      primaryAccountKey: '1:101',
      activePid: -2,
      activeAccountKey: '1:102',
      hasManualSelection: true,
    }),
  ).toBe(10);
  /** 用户已手动切到小号查看，本轮仅重读了主玩号时返回 null 保持小号焦点不跳回。 */
  expect(
    resolveBatchFocusPid({
      batchResults: [main],
      firstSuccess: 20,
      primaryAccountKey: '1:101',
      activePid: 10,
      activeAccountKey: '1:102',
      hasManualSelection: true,
    }),
  ).toBeNull();
  /** 未设置主玩号时，若当前手动选中角色本轮未成功，沿用首个成功角色。 */
  expect(
    resolveBatchFocusPid({
      batchResults: [main],
      firstSuccess: 20,
      primaryAccountKey: null,
      activePid: 10,
      activeAccountKey: '1:102',
      hasManualSelection: true,
    }),
  ).toBe(20);
});
