/** @file 验证单角色目标进程匹配纯规则：优先运行 PID、快照身份、多开绑定与单窗回退。 */
import { describe, expect, it } from 'vitest';
import { buildSingleRoleProgress } from '../src/features/account-read/model/single-role-progress';
import type { ManagedRoleBinding } from '../src/features/account-read/model/single-role-target';
import {
  formatTargetRoleDisplay,
  resolveSingleRoleTarget,
} from '../src/features/account-read/model/single-role-target';
import type { AccountSnapshot } from '../src/shared/types/account-types';

/** 用于匹配测试的两份最小角色快照。 */
const roleA: AccountSnapshot = { name: '测试角色甲', server_id: 10017, short_id: 1001 };
const roleB: AccountSnapshot = { name: '测试角色乙', server_id: 10017, short_id: 1002 };

describe('resolveSingleRoleTarget', () => {
  it('优先直接命中运行中的 activePid，不误读其他窗口', () => {
    const result = resolveSingleRoleTarget({
      clients: [{ pid: 10 }, { pid: 20 }],
      targetSnapshot: roleB,
      activePid: 20,
      snapshots: { 10: roleA, 20: roleB },
    });
    expect(result).toEqual({ kind: 'matched', client: { pid: 20 }, reason: 'active-pid' });
  });

  it('归档负编号在多窗口下优先按快照身份与多开绑定唯一定位', () => {
    const bySnapshot = resolveSingleRoleTarget({
      clients: [{ pid: 10 }, { pid: 20 }],
      targetSnapshot: roleB,
      activePid: -1,
      snapshots: { [-1]: roleB, 10: roleA, 20: roleB },
    });
    expect(bySnapshot).toEqual({
      kind: 'matched',
      client: { pid: 20 },
      reason: 'snapshot-identity',
    });

    const bindings: ManagedRoleBinding[] = [
      {
        label: '大号窗口',
        running: true,
        role: { name: '测试角色甲', server_id: 10017, short_id: 1001 },
      },
    ];
    const byTitle = resolveSingleRoleTarget({
      clients: [
        { pid: 10, window_title: '大号窗口' },
        { pid: 20, window_title: '小号窗口' },
      ],
      targetSnapshot: roleA,
      activePid: -1,
      snapshots: { [-1]: roleA },
      managedBindings: bindings,
    });
    expect(byTitle).toEqual({
      kind: 'matched',
      client: { pid: 10, window_title: '大号窗口' },
      reason: 'window-title',
    });
  });

  it('多窗口无法唯一确认时返回 ambiguous；仅单窗时直接定位；无窗口返回 empty', () => {
    expect(
      resolveSingleRoleTarget({
        clients: [{ pid: 10 }, { pid: 20 }],
        targetSnapshot: roleA,
        activePid: -1,
        snapshots: { [-1]: roleA },
      }),
    ).toEqual({ kind: 'ambiguous', clients: [{ pid: 10 }, { pid: 20 }] });

    expect(
      resolveSingleRoleTarget({
        clients: [{ pid: 30 }],
        targetSnapshot: roleA,
        activePid: -1,
        snapshots: { [-1]: roleA },
      }),
    ).toEqual({ kind: 'matched', client: { pid: 30 }, reason: 'single-client' });

    expect(
      resolveSingleRoleTarget({
        clients: [],
        targetSnapshot: roleA,
        activePid: -1,
        snapshots: { [-1]: roleA },
      }),
    ).toEqual({ kind: 'empty' });
  });

  it('支持多开绑定 PID 命中、跳过已知异号进程与阶段进度映射', () => {
    const bindingWithPid: ManagedRoleBinding[] = [
      {
        label: '绑定大号',
        running: true,
        pid: 40,
        role: { name: '测试角色甲', server_id: 10017, short_id: 1001 },
      },
    ];
    expect(
      resolveSingleRoleTarget({
        clients: [{ pid: 10 }, { pid: 40 }],
        targetSnapshot: roleA,
        activePid: null,
        snapshots: {},
        managedBindings: bindingWithPid,
      }),
    ).toEqual({ kind: 'matched', client: { pid: 40 }, reason: 'binding-pid' });

    expect(
      resolveSingleRoleTarget({
        clients: [
          { pid: 10, window_title: '测试角色甲-相伴长情' },
          { pid: 20, window_title: '其他窗口' },
        ],
        targetSnapshot: roleA,
        activePid: -1,
        snapshots: { [-1]: roleA, 10: roleB },
      }).kind,
    ).toBe('ambiguous');

    expect(formatTargetRoleDisplay(null)).toEqual({
      name: '当前角色',
      serverText: '尚未读取角色快照',
      shortIdText: null,
    });
    expect(buildSingleRoleProgress('partial', 10, null).percent).toBe(100);
    expect(buildSingleRoleProgress('scan-error', null, null).badge).toBe('检测失败');
    expect(buildSingleRoleProgress('failed', 10, null).badge).toBe('读取失败');
  });
});
