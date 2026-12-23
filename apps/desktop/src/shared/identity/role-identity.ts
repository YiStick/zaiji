/** @file 描述已读取角色的稳定身份，供档案展示和登录绑定共同使用。 */
import { getServerName } from '../catalog/servers';
import type { AccountSnapshot } from '../types/account-types';
import { buildAccountKey } from './account-key';

/** 区服编号和角色编号共同识别一个游戏角色。 */
export interface RoleIdentity {
  /** 读取到的角色名称、区服编号和角色编号。 */
  name: string;
  server_id: number;
  short_id: number;
  /** 实际读取的原区服，仅用于展示；不改变角色稳定身份。 */
  old_server_id?: number | null;
}

/** 生成玩家可理解的角色备注，不展示内部区服编号。
 * @param role 已读取并识别的角色。
 * @returns 角色名称与中文区服组成的备注。
 */
export function roleIdentityLabel(role: RoleIdentity): string {
  return `${role.name}-${getServerName(role.old_server_id ?? role.server_id) ?? '区服待识别'}`;
}

/** 从当前与历史读取结果提取可供选择的身份，先出现的数据优先。
 * @param snapshots 按新到旧排列的已读取快照。
 * @returns 去重后的有效角色身份；缺失身份不创建候选。
 */
export function knownRoleIdentities(snapshots: AccountSnapshot[]): RoleIdentity[] {
  /** 以稳定身份去重，昵称相同的不同角色仍各自保留。 */
  const roles = new Map<string, RoleIdentity>();
  for (const snapshot of snapshots) {
    /** 数字和数字字符串统一转换，空值、非整数及非正数不参与绑定。 */
    const server = Number(snapshot.server_id);
    const role = Number(snapshot.short_id);
    if (
      !Number.isSafeInteger(server) ||
      server <= 0 ||
      !Number.isSafeInteger(role) ||
      role <= 0 ||
      !snapshot.name?.trim()
    )
      continue;
    const key = buildAccountKey(server, role);
    if (!key) continue;
    if (!roles.has(key)) {
      /** 保留实际读取的原区服；旧快照不能从昵称或合区大区反推出原区服。 */
      const original = originalServerId(snapshot, []);
      roles.set(key, {
        name: snapshot.name,
        server_id: server,
        short_id: role,
        ...(original ? { old_server_id: original } : {}),
      });
    }
  }
  return [...roles.values()];
}

/** 复用同一角色的实际核对结果补全旧快照，禁止仅按昵称或合区编号匹配。
 * @param role 需要补充区服的角色或快照。
 * @param verified 已从游戏读取并核对的身份。
 * @returns 有效原区服编号；没有可靠数据时保持缺失。
 */
export function originalServerId(
  role: Pick<AccountSnapshot, 'server_id' | 'short_id' | 'old_server_id'>,
  verified: RoleIdentity[],
): number | undefined {
  /** 当前读取优先，再按当前区服和角色编号查找同一角色的核对记录。 */
  const own = Number(role.old_server_id);
  if (Number.isSafeInteger(own) && own > 0) return own;
  const match = verified.find(
    (item) => item.server_id === Number(role.server_id) && item.short_id === Number(role.short_id),
  );
  const original = Number(match?.old_server_id);
  return Number.isSafeInteger(original) && original > 0 ? original : undefined;
}

/** 给已有候选补充已核实的原区服，保留当前区服及角色编号。
 * @param roles 当前与历史角色候选。
 * @param verified 独立绑定窗口实际读取的角色。
 * @returns 不改变原始对象的展示候选。
 */
export function supplementOriginalServers(
  roles: RoleIdentity[],
  verified: RoleIdentity[],
): RoleIdentity[] {
  return roles.map((role) => {
    /** 缺失时不伪造原区服。 */
    const original = originalServerId(role, verified);
    return original ? { ...role, old_server_id: original } : role;
  });
}
