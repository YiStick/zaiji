/** @file 根据顶部当前角色与运行进程列表唯一定位单角色读取目标，无法唯一确认时交由用户点选。 */
import { formatRoleServer, getServerName } from '../../../shared/catalog/servers';
import { resolveSnapshotAccountKey } from '../../../shared/identity/account-key';
import type { RoleIdentity } from '../../../shared/identity/role-identity';
import { roleIdentityLabel } from '../../../shared/identity/role-identity';
import type { AccountSnapshot, GameClient } from '../../../shared/types/account-types';

/** 多开账号档案中用于辅助定位运行窗口的最小只读契约。 */
export interface ManagedRoleBinding {
  /** 玩家为该档案设置的备注标题。 */
  readonly label: string;
  /** 已核对的角色身份；尚未核对时为空。 */
  readonly role: RoleIdentity | null;
  /** 该档案当前是否处于运行状态。 */
  readonly running: boolean;
  /** 可选的已知运行进程编号；未提供时回退至窗口标题匹配。 */
  readonly pid?: number | null;
}

/** 单角色目标定位的纯输入参数。 */
export interface SingleRoleTargetInput {
  /** 本轮最新检测到的运行中游戏客户端列表。 */
  readonly clients: readonly GameClient[];
  /** 顶部当前选中的角色快照；尚未选定角色时为空。 */
  readonly targetSnapshot: AccountSnapshot | null;
  /** 当前角色在会话中的内部编号；正数为会话进程号，负数为历史恢复档案。 */
  readonly activePid: number | null;
  /** 当前会话已知快照表，用于按运行态进程核对稳定身份。 */
  readonly snapshots: Readonly<Record<number, AccountSnapshot>>;
  /** 可选的多开托管账号绑定记录。 */
  readonly managedBindings?: readonly ManagedRoleBinding[];
}

/** 命中目标游戏窗口的具体依据，用于在弹框内向用户透明展示。 */
export type SingleRoleMatchReason =
  'active-pid' | 'snapshot-identity' | 'binding-pid' | 'window-title' | 'single-client' | 'manual';

/** 单角色目标解析的可区分联合结果。 */
export type SingleRoleTargetResolution =
  | { readonly kind: 'empty' }
  | {
      readonly kind: 'matched';
      readonly client: GameClient;
      readonly reason: Exclude<SingleRoleMatchReason, 'manual'>;
    }
  | {
      readonly kind: 'ambiguous';
      readonly clients: readonly GameClient[];
    };

/** 弹框头部展示的目标角色摘要信息。 */
export interface TargetRoleDisplay {
  /** 角色名称；缺失时展示占位说明。 */
  readonly name: string;
  /** 中文区服说明，包含合区前后信息。 */
  readonly serverText: string;
  /** 角色编号文本；未知时为空值。 */
  readonly shortIdText: string | null;
}

/** 匹配依据对应的可读中文说明。 */
export const SINGLE_ROLE_MATCH_REASON_LABEL: Readonly<Record<SingleRoleMatchReason, string>> = {
  'active-pid': '已直接匹配当前角色所在游戏窗口',
  'snapshot-identity': '已按角色身份匹配到运行中的游戏窗口',
  'binding-pid': '已按账号绑定进程匹配到目标游戏窗口',
  'window-title': '已按托管窗口标题匹配到目标游戏窗口',
  'single-client': '当前仅运行 1 个游戏窗口，已自动定位',
  manual: '已按你的选择定位目标游戏窗口',
};

/**
 * 收集目标角色可能对应的托管窗口精确标题，避免跨角色同名冲突。
 * @param targetSnapshot 当前目标角色快照。
 * @param targetKey 当前目标角色的稳定身份键。
 * @param managedBindings 可选的多开账号绑定列表。
 * @returns 可用于精确比对的窗口标题集合。
 */
function collectExpectedTitles(
  targetSnapshot: AccountSnapshot | null,
  targetKey: string | null,
  managedBindings: readonly ManagedRoleBinding[],
): Set<string> {
  /** titles 收集目标角色的候选精确窗口标题。 */
  const titles = new Set<string>();
  const roleName = targetSnapshot?.name?.trim();
  if (roleName && targetSnapshot) {
    /** originalServer 与 currentServer 分别取原区服与当前区服中文名。 */
    const originalServer = getServerName(targetSnapshot.old_server_id);
    const currentServer = getServerName(targetSnapshot.server_id);
    if (originalServer) titles.add(`${roleName}-${originalServer}`);
    if (currentServer) titles.add(`${roleName}-${currentServer}`);
  }
  if (!targetKey) return titles;
  /** otherLabels 记录其他运行中账号使用的备注标题，避免同名备注造成误匹配。 */
  const otherLabels = new Set(
    managedBindings
      .filter(
        (item) =>
          item.running && (!item.role || resolveSnapshotAccountKey(item.role) !== targetKey),
      )
      .map((item) => item.label.trim())
      .filter(Boolean),
  );
  for (const binding of managedBindings) {
    if (!binding.running || !binding.role || resolveSnapshotAccountKey(binding.role) !== targetKey)
      continue;
    titles.add(roleIdentityLabel(binding.role));
    const trimmedLabel = binding.label.trim();
    if (trimmedLabel && !otherLabels.has(trimmedLabel)) titles.add(trimmedLabel);
  }
  return titles;
}

/**
 * 判断运行窗口是否已确认为其他角色，防止标题巧合导致读错号。
 * @param pid 候选游戏进程编号。
 * @param targetKey 当前目标角色稳定身份键。
 * @param snapshots 当前会话已有快照表。
 * @returns 已明确属于不同角色时返回真。
 */
function isKnownDifferentRole(
  pid: number,
  targetKey: string | null,
  snapshots: Readonly<Record<number, AccountSnapshot>>,
): boolean {
  if (!targetKey) return false;
  /** known 是该进程在当前会话里已读出的角色身份键。 */
  const known = resolveSnapshotAccountKey(snapshots[pid]);
  return Boolean(known && known !== targetKey);
}

/**
 * 解析当前角色应读取的单个运行进程；无法唯一确定时返回候选列表交由用户选择。
 * @param input 最新进程列表、当前选中角色、会话快照与多开绑定。
 * @returns 无窗口、唯一命中或需人工选择的解析结果。
 */
export function resolveSingleRoleTarget(input: SingleRoleTargetInput): SingleRoleTargetResolution {
  const { clients, targetSnapshot, activePid, snapshots, managedBindings = [] } = input;
  if (clients.length === 0) return { kind: 'empty' };

  /** 1. 优先直接命中当前会话正在使用的运行态正数 PID。 */
  if (activePid != null && activePid > 0) {
    const direct = clients.find((client) => client.pid === activePid);
    if (direct) return { kind: 'matched', client: direct, reason: 'active-pid' };
  }

  /** targetKey 为当前目标角色的稳定身份键，用于无直接 PID 时的精确身份匹配。 */
  const targetKey = resolveSnapshotAccountKey(targetSnapshot);

  /** 2. 历史/归档快照或旧 PID 失效时，优先在会话快照中按稳定身份匹配唯一运行进程。 */
  if (targetKey) {
    const bySnapshot = clients.filter(
      (client) => resolveSnapshotAccountKey(snapshots[client.pid]) === targetKey,
    );
    if (bySnapshot.length === 1) {
      return { kind: 'matched', client: bySnapshot[0], reason: 'snapshot-identity' };
    }

    /** 3. 若多开档案携带了已知运行进程编号，则按唯一进程编号匹配。 */
    const boundPids = new Set(
      managedBindings
        .filter(
          (item) =>
            item.running &&
            item.role != null &&
            resolveSnapshotAccountKey(item.role) === targetKey &&
            item.pid != null &&
            item.pid > 0,
        )
        .map((item) => item.pid as number),
    );
    const byBindingPid = clients.filter((client) => boundPids.has(client.pid));
    if (byBindingPid.length === 1) {
      return { kind: 'matched', client: byBindingPid[0], reason: 'binding-pid' };
    }
  }

  /** 4. 按托管窗口标题精确匹配，且排除已知属于其他角色的进程。 */
  const expectedTitles = collectExpectedTitles(targetSnapshot, targetKey, managedBindings);
  if (expectedTitles.size > 0) {
    const byTitle = clients.filter((client) => {
      const title = client.window_title?.trim();
      return Boolean(
        title &&
        expectedTitles.has(title) &&
        !isKnownDifferentRole(client.pid, targetKey, snapshots),
      );
    });
    if (byTitle.length === 1) {
      return { kind: 'matched', client: byTitle[0], reason: 'window-title' };
    }
  }

  /** 5. 仅运行 1 个游戏窗口时直接定位该进程。 */
  if (clients.length === 1) {
    return { kind: 'matched', client: clients[0], reason: 'single-client' };
  }

  /** 6. 多个运行窗口且无法唯一确定时绝不猜号，交由用户在弹框内点选。 */
  return { kind: 'ambiguous', clients };
}

/**
 * 生成弹框头部展示的角色名称、区服与编号摘要。
 * @param snapshot 当前目标或已更新的角色快照。
 * @returns 可直接渲染的角色摘要。
 */
export function formatTargetRoleDisplay(snapshot: AccountSnapshot | null): TargetRoleDisplay {
  if (!snapshot) {
    return { name: '当前角色', serverText: '尚未读取角色快照', shortIdText: null };
  }
  return {
    name: snapshot.name?.trim() || '未识别角色',
    serverText: formatRoleServer(snapshot.server_id, snapshot.old_server_id),
    shortIdText: snapshot.short_id != null ? `ID ${snapshot.short_id}` : null,
  };
}

/**
 * 为候选运行窗口生成展示标题，与连接弹框保持一致口径。
 * @param client 运行中的游戏客户端。
 * @param index 列表序号（从 0 开始）。
 * @param snapshot 该进程已有的会话快照。
 * @returns 窗口主标题。
 */
export function formatClientChoiceLabel(
  client: GameClient,
  index: number,
  snapshot: AccountSnapshot | undefined,
): string {
  return client.window_title?.trim() || snapshot?.name?.trim() || `阴阳师客户端 ${index + 1}`;
}
