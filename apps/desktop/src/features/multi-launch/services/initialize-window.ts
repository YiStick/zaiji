/** @file 单次IPC完成原生等待、许可、定位与尺寸确认，返回经过校验的实际结果。 */
import { Channel, invoke } from '@tauri-apps/api/core';
import {
  parseStartupResult,
  type StartupPlacement,
  type StartupControls,
} from '../model/startup-task';
import type { WindowProfile } from '../model/window-types';
import type { LaunchPerformance } from './launch-performance';

/** 初始化一个本轮新建窗口，窗口等待不受其他窗口的尺寸许可阻塞。
 * @param profile 同一轮持久配置快照。
 * @param configuration 固定的尺寸策略。
 * @param token 可选的当前原生批次。
 * @param placement 缓存已知时的同屏预设位置。
 * @param onVisible 本轮有效可见里程碑回调，结束后不再通知。
 * @param diagnostics 本轮固定版本及只读负载诊断开关。
 * @returns 原生实际可见、尺寸结果与阶段计时。
 */
export async function initializeWindow(
  profile: WindowProfile,
  configuration: LaunchPerformance,
  token?: string,
  placement?: StartupPlacement,
  onVisible?: () => void,
  diagnostics?: StartupControls,
) {
  /** channel为可选进度，浏览器预览或通道不可用仍依靠完整结果，不改变原生任务。 */
  let channel: Channel<unknown> | undefined;
  /** active限定本轮归属，observed合并重复可见通知，收尾后不再调用前端。 */
  let active = true;
  let observed = false;
  try {
    if (Object.prototype.hasOwnProperty.call(window, '__TAURI_INTERNALS__') && onVisible) {
      channel = new Channel<unknown>();
      channel.onmessage = (event: unknown) => {
        if (
          active &&
          !observed &&
          typeof event === 'object' &&
          event !== null &&
          'phase' in event &&
          event.phase === 'visible' &&
          'elapsed_ms' in event &&
          typeof event.elapsed_ms === 'number' &&
          Number.isFinite(event.elapsed_ms) &&
          event.elapsed_ms >= 0
        ) {
          observed = true;
          onVisible();
        }
      };
    }
  } catch {
    channel = undefined;
  }
  /** value保持unknown，客户端和测试替身都必须通过相同协议验证。 */
  try {
    const value: unknown = await invoke('initialize_instance', {
      input: {
        id: profile.id,
        planVersion: diagnostics?.planVersion ?? null,
        loadSampling: diagnostics?.loadSampling ?? true,
        asynchronousMovement: diagnostics?.asynchronousMovement ?? true,
        overlapPlacement: diagnostics?.overlapPlacement ?? true,
        discoveryIntervalMs: diagnostics?.discoveryIntervalMs ?? 100,
        confirmationMs: diagnostics?.confirmationMs ?? 750,
        width: profile.width,
        height: profile.height,
        token: token ?? null,
        placement: placement ?? null,
        tuning: {
          adaptive: configuration.profile === 'adaptive',
          asynchronous: configuration.asynchronous,
        },
      },
      ...(channel ? { onEvent: channel } : {}),
    });
    if (
      diagnostics?.planVersion &&
      (typeof value !== 'object' ||
        value === null ||
        !('plan_version' in value) ||
        value.plan_version !== diagnostics.planVersion)
    )
      throw new Error('窗口初始化布局版本不一致。');
    return parseStartupResult(value, profile.width, profile.height);
  } finally {
    active = false;
  }
}
