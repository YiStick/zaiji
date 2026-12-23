/** @file 校验原生账号档案及实际角色身份；任意条目无效时拒绝整批并保留已有状态。 */
import type { MultiAccount } from './multi-account-types';

/** 判断外部值是否为普通字段容器。@param value 未知值。@returns 是否可检查字段。 */
function recordValue(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** 检查实际角色编号，不接受字符串、零或小数。@param value 未知编号。@returns 是否有效。 */
function positiveId(value: unknown): boolean {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

/** 检查可空角色及兼容旧档案的原区服。@param value 未知角色。@returns 是否完整有效或明确为空。 */
function roleValue(value: unknown): boolean {
  return (
    value === null ||
    (recordValue(value) &&
      typeof value.name === 'string' &&
      Boolean(value.name.trim()) &&
      positiveId(value.server_id) &&
      positiveId(value.short_id) &&
      (value.old_server_id === undefined ||
        value.old_server_id === null ||
        positiveId(value.old_server_id)))
  );
}

/** 检查可空窗口编号或错误说明。@param value 未知文本。@returns 是否为文本或明确空值。 */
function nullableText(value: unknown): boolean {
  return value === null || typeof value === 'string';
}

/** 检查单条档案的必需字段与所有已知可选字段。@param value 原生条目。@returns 是否可安全展示。 */
function accountValue(value: unknown): value is MultiAccount {
  if (
    !recordValue(value) ||
    typeof value.id !== 'string' ||
    !value.id.trim() ||
    typeof value.label !== 'string' ||
    !value.label.trim() ||
    !roleValue(value.role) ||
    typeof value.running !== 'boolean' ||
    !nullableText(value.window_id)
  )
    return false;
  /** 可选字段允许旧版本缺失，提供时仍须符合实际格式。 */
  return (
    (value.expected_role === undefined || roleValue(value.expected_role)) &&
    (value.binding_window_id === undefined || nullableText(value.binding_window_id)) &&
    (value.binding_error === undefined || nullableText(value.binding_error)) &&
    ['binding_verified', 'binding_logged_in', 'binding_closed', 'binding_reminded'].every(
      (field) => value[field] === undefined || typeof value[field] === 'boolean',
    )
  );
}

/**
 * 收窄原生返回的完整列表，不过滤损坏条目或推测缺失身份。
 * @param value 未知原生结果。
 * @returns 全部通过校验且标识不重复的档案；无效时抛错。
 */
export function validateMultiAccounts(value: unknown): MultiAccount[] {
  if (!Array.isArray(value)) throw new Error('账号档案返回格式无效。');
  /** accounts 只保存已收窄条目；ids 防止重复标识覆盖已有窗口归属。 */
  const accounts: MultiAccount[] = [];
  const ids = new Set<string>();
  for (const item of value as unknown[]) {
    if (!accountValue(item) || ids.has(item.id))
      throw new Error('账号档案条目格式无效或标识重复。');
    ids.add(item.id);
    accounts.push(item);
  }
  return accounts;
}
