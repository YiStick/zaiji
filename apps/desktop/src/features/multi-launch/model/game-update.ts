/** @file 校验首窗更新反馈，共用检查阶段与重新启动提示。 */

/** 首窗更新并退出后显示，直到用户关闭提示或重新启动。 */
export const gameUpdatedMessage = '游戏更新已完成，首个窗口已关闭。请重新启动多开。';

/** 验证原生命令的更新完成结果。
 * @param value 原生启动的未知返回值。
 * @returns 是否确认更新完成且首窗已关闭。
 */
export function requiresLaunchRestart(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    'restartRequired' in value &&
    value.restartRequired === true
  );
}

/** 将已知原生状态转成进度说明。
 * @param value 原生通道的未知状态值。
 * @returns 当前更新阶段说明，未知状态无返回值。
 */
export function updateStageLabel(value: unknown): string | undefined {
  switch (value) {
    case 'checking':
      return '等待首窗检查游戏更新';
    case 'updating':
      return '游戏正在更新，后续窗口暂停启动';
    case 'closing':
      return '游戏更新完成，正在关闭首窗';
    default:
      return undefined;
  }
}
