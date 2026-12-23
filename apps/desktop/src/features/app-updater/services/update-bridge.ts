/** @file 应用增量更新 Tauri IPC 桥接与本地偏好读写（非桌面环境保持诚实预览降级）。 */
import { Channel, invoke } from '@tauri-apps/api/core';
import {
  persistClientSetting,
  readClientSetting,
} from '../../../shared/preferences/client-settings';
import {
  APP_UPDATER_CONFIG_KEY,
  normalizeAppUpdateConfig,
  parseAppUpdateConfig,
  serializeAppUpdateConfig,
  validateUpdateMirrorPrefix,
  type AppUpdateApplyResult,
  type AppUpdateCheckResult,
  type AppUpdateConfig,
  type AppUpdateProgress,
} from '../model/update-types';

/** 判断当前是否运行于 Tauri 原生桌面宿主环境。 */
export function isDesktopUpdaterAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    Object.prototype.hasOwnProperty.call(window, '__TAURI_INTERNALS__')
  );
}

/** 读取本机保存的应用更新偏好。 */
export function readAppUpdateConfig(): AppUpdateConfig {
  return parseAppUpdateConfig(readClientSetting(APP_UPDATER_CONFIG_KEY));
}

/** 校验并持久化应用更新偏好。 */
export async function saveAppUpdateConfig(next: AppUpdateConfig): Promise<AppUpdateConfig> {
  const clean = normalizeAppUpdateConfig(next);
  const error = validateUpdateMirrorPrefix(clean.mirrorPrefix);
  if (error) throw new Error(error);
  await persistClientSetting(APP_UPDATER_CONFIG_KEY, serializeAppUpdateConfig(clean));
  return clean;
}

/** 获取当前桌面端版本号；非桌面预览环境返回 `null`。 */
export async function fetchAppVersion(): Promise<string | null> {
  if (!isDesktopUpdaterAvailable()) return null;
  return invoke<string>('get_app_version');
}

/** 触发后端拉取并 Ed25519 验签最新更新清单。 */
export async function invokeCheckAppUpdate(mirrorPrefix: string): Promise<AppUpdateCheckResult> {
  if (!isDesktopUpdaterAvailable()) {
    return {
      status: 'unconfigured',
      currentVersion: '预览模式',
      latestVersion: null,
      publishedAt: null,
      notes: null,
      releaseTag: null,
      mode: null,
      deltaBytes: null,
      fullBytes: null,
      fallbackReason: null,
      canAutoApply: false,
      message: '当前为网页预览模式，桌面端运行后可检查并应用增量更新。',
    };
  }
  const prefix = mirrorPrefix.trim();
  return invoke<AppUpdateCheckResult>('check_app_update', {
    mirrorPrefix: prefix.length > 0 ? prefix : null,
  });
}

/** 触发后端下载并应用增量更新（或回退完整安全覆盖安装包），实时接收阶段进度。 */
export async function invokeDownloadAndApplyUpdate(
  mirrorPrefix: string,
  preferFull: boolean,
  onProgress: (progress: AppUpdateProgress) => void,
): Promise<AppUpdateApplyResult> {
  if (!isDesktopUpdaterAvailable()) {
    throw new Error('当前为网页预览模式，无法执行客户端更新。');
  }
  const channel = new Channel<AppUpdateProgress>();
  channel.onmessage = onProgress;
  const prefix = mirrorPrefix.trim();
  return invoke<AppUpdateApplyResult>('download_and_apply_update', {
    mirrorPrefix: prefix.length > 0 ? prefix : null,
    preferFull,
    onEvent: channel,
  });
}

/** 取消进行中的更新下载任务。 */
export async function invokeCancelAppUpdate(): Promise<boolean> {
  if (!isDesktopUpdaterAvailable()) return false;
  return invoke<boolean>('cancel_app_update');
}

/** 增量更新落盘后拉起新版客户端并优雅退出当前实例。 */
export async function invokeRelaunchAfterUpdate(): Promise<void> {
  if (!isDesktopUpdaterAvailable()) return;
  await invoke<void>('relaunch_after_update');
}
