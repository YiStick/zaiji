/**
 * @file 从游戏区服配置快照中按服务器编号查找显示名称。
 */
import serverNames from './data/servers/servers.json';

/**
 * 查询游戏区服的中文名称。
 * @param serverId 游戏返回的区服编号。
 * @returns 区服名称；未收录时返回空值，避免猜测。
 */
export function getServerName(serverId: string | number | null | undefined): string | null {
  /** names 将静态服务器映射作为动态编号字典查询。 */
  const names: Record<string, string> = serverNames;
  return serverId == null ? null : (names[String(serverId)] ?? null);
}

/** 展示角色原区服及合区后的大区名称，同名时不重复显示。
 * @param serverId 当前区服编号。
 * @param oldServerId 实际读取的原区服编号。
 * @returns 中文区服说明；缺失或未知时如实显示，不向玩家展示内部编号。
 */
export function formatRoleServer(
  serverId: string | number | null | undefined,
  oldServerId?: string | number | null,
): string {
  /** 当前与原区服分别查表，缺失原区服时只显示已知名称。 */
  const current = getServerName(serverId);
  const original = getServerName(oldServerId);
  if (original && current && original !== current) return `${original}（${current}）`;
  return (
    original ?? current ?? (serverId == null && oldServerId == null ? '区服未读取' : '区服待识别')
  );
}
