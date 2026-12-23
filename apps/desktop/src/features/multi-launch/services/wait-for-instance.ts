/** @file 等待新启动游戏的主窗口出现，及时发现退出或取消。 */
import { invoke } from '@tauri-apps/api/core';

/** 原生每段最多等待一秒，前端仅在分段之间检查取消；总预算仍为一分钟。 */
const waitSliceMs = 1000;
const waitBudgetMs = 60000;
/** 防止异常后端立即返回“未出现”造成忙循环，正常原生等待不会产生额外延迟。 */
const minimumEmptyWaitMs = 25;

/** 等待游戏主窗口准备好，不代表账号已经登录。
 * @param id 本次启动的实例标识。
 * @param cancelled 批量队列是否取消。
 * @returns 窗口出现返回真，取消返回假；退出或超时抛出错误。
 */
export async function waitForInstance(id: string, cancelled: () => boolean): Promise<boolean> {
  /** deadline 使用单调时钟，原生负责事件订阅、退出检测及低频兜底。 */
  const deadline = performance.now() + waitBudgetMs;
  while (performance.now() < deadline && !cancelled()) {
    const began = performance.now();
    /** ready 只接受布尔结果，原生命令返回不代表尺寸已经稳定。 */
    const ready: unknown = await invoke('wait_instance_window', {
      id,
      timeoutMs: Math.min(waitSliceMs, Math.max(1, Math.ceil(deadline - performance.now()))),
    });
    if (typeof ready !== 'boolean') throw new Error('窗口等待结果无效。');
    if (ready) return !cancelled();
    const remaining = minimumEmptyWaitMs - (performance.now() - began);
    if (remaining > 0) await new Promise<void>((resolve) => window.setTimeout(resolve, remaining));
  }
  if (cancelled()) return false;
  throw new Error('等待游戏窗口超时。');
}
