/** @file 启动前恢复独立设置文件，界面缓存只作兼容；顺序保存并明确报告失败。 */
import { invoke } from '@tauri-apps/api/core';
import { getClientCategoryLogger } from '../logging/client-logger';
import {
  clientSettingKeys,
  parseClientSettings,
  sanitizeLegacySettingValue,
  validateClientSetting,
} from './client-settings-schema';
import type { ClientSettings } from './client-settings-schema';

/** settings 仅在原生文件与兼容缓存全部校验完成后生效；queue 串行保存，避免旧值覆盖新值。 */
let settings: ClientSettings | undefined;
let queue = Promise.resolve();
/** configLossGuard 为 true 时表示后端检测到配置异常丢失或残存待恢复对象，禁止自动生成并覆盖默认空白双窗。 */
let configLossGuard = false;
/** 设置错误事件仅包含提示文字，不包含账号或配置内容。 */
export const clientSettingsErrorEvent = 'client-settings-save-error';

/** 查询当前是否处于配置异常丢失防覆盖守卫状态。
 * @returns 守卫激活时返回 true。
 */
export function isConfigLossGuardActive(): boolean {
  return configLossGuard;
}

/** 更新配置异常丢失防覆盖守卫状态（供恢复面板同步与单测使用）。
 * @param active 是否激活防覆盖守卫。
 * @returns 无返回值。
 */
export function setConfigLossGuard(active: boolean): void {
  configLossGuard = active;
}

/** 原生设置缺失时查询冷启动恢复摘要，确认是否触发异常丢失守卫。
 * @returns 后端报告 `config_loss_guard === true` 时返回 true，调用失败安全回退 false。
 */
async function readRecoveryGuard(): Promise<boolean> {
  try {
    const summary = await invoke<unknown>('get_recovery_summary');
    return (
      typeof summary === 'object' &&
      summary !== null &&
      'config_loss_guard' in summary &&
      summary.config_loss_guard === true
    );
  } catch (error) {
    getClientCategoryLogger('storage').warn('读取冷启动恢复摘要失败，按无守卫处理', {
      context: { reason: error instanceof Error ? error.message : String(error) },
    });
    return false;
  }
}

/** 在任何配置 Hook 挂载前恢复备份，首次使用才迁移旧缓存。
 * @returns 恢复任务；失败时不挂载会自动写默认值的页面。
 */
export async function initializeClientSettings(): Promise<void> {
  if (!Object.prototype.hasOwnProperty.call(window, '__TAURI_INTERNALS__')) return;
  /** restored 是权威文件；缺失条目才读取旧缓存，不覆盖文件中已经恢复的配置。 */
  const restored = parseClientSettings(await invoke<unknown>('get_client_settings'));
  const nativeWasEmpty = Object.keys(restored.values).length === 0;
  let migrated = false;
  for (const key of clientSettingKeys) {
    if (restored.values[key] !== undefined) continue;
    const value = localStorage.getItem(key);
    if (value === null) continue;
    try {
      const sanitized = sanitizeLegacySettingValue(key, value);
      restored.values[key] = sanitized;
      migrated = true;
    } catch (error) {
      getClientCategoryLogger('storage').warn('跳过损坏的浏览器历史设置缓存', {
        context: { key, reason: error instanceof Error ? error.message : String(error) },
      });
      try {
        localStorage.removeItem(key);
      } catch {
        /* 缓存不可写时仅跳过迁移。 */
      }
    }
  }
  if (migrated) {
    await invoke('save_client_settings', { settings: restored });
    getClientCategoryLogger('storage').info('已将浏览器旧设置迁移至原生独立设置文件');
  }
  const multiConfigMissing =
    restored.values['pinganchong-multi-v1'] === undefined &&
    restored.values['zaiji-multi-presets-v1'] === undefined;
  configLossGuard = nativeWasEmpty && multiConfigMissing ? await readRecoveryGuard() : false;
  if (configLossGuard) {
    getClientCategoryLogger('storage').warn('检测到多开配置异常缺失，已启用防覆盖恢复守卫');
  }
  settings = restored;
}

/** 读取已恢复的设置，普通网页及独立组件测试沿用浏览器缓存。
 * @param key 已有设置键。@returns 原始值或明确缺失的 null。
 */
export function readClientSetting(key: string): string | null {
  return settings ? (settings.values[key] ?? null) : localStorage.getItem(key);
}

/** 保存最新快照，发生失败时交由界面提供重试，不吞掉原生错误。
 * @returns 所有已排队设置的落盘任务。
 */
export function flushClientSettings(): Promise<void> {
  if (!settings) return Promise.resolve();
  const pending = queue.then(() => {
    if (!settings) return;
    /** 在串行队列执行点捕获快照，避免提前捕获已回滚的并发失败值。 */
    const snapshot: ClientSettings = { version: 1, values: { ...settings.values } };
    return invoke<void>('save_client_settings', { settings: snapshot });
  });
  queue = pending.catch(() => {});
  return pending;
}

/** 保存设置；原生文件是持久来源，缓存写入失败不丢失文件中的值。
 * @param key 白名单设置名称。@param value 已序列化的设置。@returns 无返回值。
 */
export function writeClientSetting(key: string, value: string): void {
  validateClientSetting(key, value);
  if (!settings) {
    localStorage.setItem(key, value);
    return;
  }
  if (settings.values[key] === value) return;
  settings.values[key] = value;
  try {
    localStorage.setItem(key, value);
  } catch {
    /* 已恢复的内存和原生文件继续工作，不把缓存不可用解释为没有配置。 */
  }
  void flushClientSettings().catch((error) => {
    getClientCategoryLogger('storage').captureError(error, '异步保存本机设置失败', { key });
    window.dispatchEvent(new Event(clientSettingsErrorEvent));
  });
}

/** 清除白名单中的单条设置，恢复未显式配置的默认行为。
 * @param key 白名单设置名称。@returns 无返回值。
 */
export function removeClientSetting(key: string): void {
  if (!clientSettingKeys.some((item) => item === key)) {
    throw new Error('本机设置的名称或长度无效。');
  }
  if (!settings) {
    localStorage.removeItem(key);
    return;
  }
  const existed = Object.prototype.hasOwnProperty.call(settings.values, key);
  if (existed) delete settings.values[key];
  try {
    localStorage.removeItem(key);
  } catch {
    /* 已恢复的内存和原生文件继续工作，不把缓存不可用解释为清理失败。 */
  }
  if (existed) {
    void flushClientSettings().catch(() => {
      window.dispatchEvent(new Event(clientSettingsErrorEvent));
    });
  }
}

/** 等待独立设置实际保存后再允许调用方启用；失败恢复内存中的旧值，保留界面草稿。
 * @param key 白名单名称。@param value 已校验的序列化内容。@returns 保存完成，失败明确抛出。
 */
export async function persistClientSetting(key: string, value: string): Promise<void> {
  validateClientSetting(key, value);
  if (!settings) {
    localStorage.setItem(key, value);
    return;
  }
  const previous = settings.values[key];
  settings.values[key] = value;
  const pending = queue.then(async () => {
    if (!settings) return;
    const snapshot: ClientSettings = { version: 1, values: { ...settings.values } };
    try {
      await invoke<void>('save_client_settings', { settings: snapshot });
    } catch (error) {
      if (settings.values[key] === value) {
        if (previous === undefined) delete settings.values[key];
        else settings.values[key] = previous;
      }
      throw error;
    }
  });
  queue = pending.catch(() => {});
  await pending;
  try {
    localStorage.setItem(key, value);
  } catch {
    /* 原生文件已经成功提交，缓存失败不会丢失生效配置。 */
  }
}
