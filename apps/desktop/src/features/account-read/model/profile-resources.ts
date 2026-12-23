/** @file 读取档案卡片的已验证资源余额，保留零值与缺失、异常的区别。 */
import type { AccountSnapshot } from '../../../shared/types/account-types';

/**
 * 从快照中读取唯一且有效的资源余额。
 * @param snapshot 当前角色快照，资源读取失败时保持未知。
 * @param resourceId 已核实的游戏资源类型编号。
 * @returns 非负整数余额；未读取、未匹配、重复或损坏时为空。
 */
export function profileResourceAmount(
  snapshot: AccountSnapshot,
  resourceId: number,
): number | null {
  if (!Array.isArray(snapshot.items) || snapshot.errors?.items) return null;
  /** matches 只比较实际编号，不根据相似资源名称推断余额。 */
  const matches = snapshot.items.filter((item) => String(item.id) === String(resourceId));
  if (matches.length !== 1) return null;
  /** amount 必须是有效数量，明确的零余额仍保留。 */
  const amount = matches[0].amount;
  return Number.isSafeInteger(amount) && amount >= 0 ? amount : null;
}

/**
 * 格式化卡片上的数量与积分，不将未知值补成零。
 * @param value 原始数量；空值或非法数量显示未读取。
 * @param unit 可选显示单位，按统一间距附在数值后。
 * @returns 可直接展示的中文数字文本。
 */
export function formatProfileNumber(value: number | null | undefined, unit = ''): string {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) return '未读取';
  return `${value.toLocaleString('zh-CN')}${unit ? ` ${unit}` : ''}`;
}
