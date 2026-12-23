/** @file 桌宠窗口与设置之间的桥接；网页版仅保存预览偏好。 */
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

/** 浏览器预览使用的本机设置键，与账号快照分开保存。 */
const previewKey = 'yys-helper.desktop-pet';

/** 校验原生开关结果，不将字符串或数字当成成功状态。@param value 未知结果。@returns 实际布尔值。 */
function enabledValue(value: unknown): boolean {
  if (typeof value !== 'boolean') throw new Error('桌宠开关返回格式无效');
  return value;
}

/** 检查当前页面是否由桌面客户端承载。@returns 是否可使用原生窗口。 */
export function isPetDesktop(): boolean {
  return Object.prototype.hasOwnProperty.call(window, '__TAURI_INTERNALS__');
}

/** 读取并恢复桌宠开关。@returns 已保存的开启状态。 */
export async function readPetEnabled(): Promise<boolean> {
  if (isPetDesktop()) return enabledValue(await invoke<unknown>('get_desktop_pet_enabled'));
  return localStorage.getItem(previewKey) === 'true';
}

/**
 * 应用并保存开关；原生失败时抛出错误，设置页不会误报成功。
 * @param enabled 是否显示桌宠。
 * @returns 实际保存的状态。
 */
export async function writePetEnabled(enabled: boolean): Promise<boolean> {
  if (isPetDesktop())
    return enabledValue(await invoke<unknown>('set_desktop_pet_enabled', { enabled }));
  localStorage.setItem(previewKey, String(enabled));
  window.dispatchEvent(new CustomEvent<boolean>('desktop-pet-state', { detail: enabled }));
  return enabled;
}

/**
 * 订阅桌宠自身的收起操作，保证设置页同步更新。
 * @param update 接收实际开启状态的回调。
 * @returns 取消事件订阅的方法。
 */
export async function watchPetEnabled(update: (enabled: boolean) => void): Promise<() => void> {
  if (isPetDesktop())
    return listen<unknown>('desktop-pet-state', (event) => {
      if (typeof event.payload === 'boolean') update(event.payload);
    });
  /** 接收浏览器预览中的同页面状态广播。@param event 自定义开关事件。@returns 无返回值。 */
  function receive(event: Event): void {
    if (event instanceof CustomEvent && typeof event.detail === 'boolean') update(event.detail);
  }
  window.addEventListener('desktop-pet-state', receive);
  return () => window.removeEventListener('desktop-pet-state', receive);
}

/**
 * 读取并清空后端启动恢复时生成的一次性桌宠自动关闭提示；非桌面端返回 null。
 * @returns 去除首尾空白的中文提示文案，无提示时返回 null。
 */
export async function takePetStartupNotice(): Promise<string | null> {
  if (!isPetDesktop()) return null;
  /** value 为原生端返回的可选提示文本，运行时显式收窄为非空字符串。 */
  const value: unknown = await invoke<unknown>('take_pet_startup_notice');
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** 判断三维模型报错是否属于本地模型缺失或 404。@param reason 原始错误文本。@returns 是否缺失模型。 */
export function isMissingPetModelError(reason: string): boolean {
  return /(?:404|not found|petmodel\.localhost|no such file|enoent|模型.*缺失|模型文件不存在)/i.test(
    reason,
  );
}
