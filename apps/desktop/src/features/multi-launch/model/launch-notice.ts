/** @file 构造多开页面顶部操作反馈条目的纯转换函数。 */
import type { OperationNoticeItem } from '@zaiji/ui';

/** 将多开控制器的反馈文本转换为 OperationNotice 条目数组。
 * @param message 当前反馈文本。
 * @param persistent 是否常驻不自动消失。
 * @returns 反馈条目列表。
 */
export function buildLaunchNoticeItems(
  message: string,
  persistent: boolean,
): readonly OperationNoticeItem[] {
  if (!message) return [];
  return [
    {
      id: `multi-launch-notice:${message}`,
      tone: 'info',
      message,
      persistent,
      durationMs: 5000,
    },
  ];
}
