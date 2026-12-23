/** @file 桌崽位置设置的前后端桥接：桌面端走受控原生命令与事件，网页预览回退 localStorage。 */
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  defaultPetPositionConfig,
  parsePetPositionConfig,
  PET_POSITION_EVENT,
  PET_POSITION_PREVIEW_KEY,
  type PetPositionAnchor,
  type PetPositionConfig,
} from '../model/pet-position-config';
import { isPetDesktop } from './pet-bridge';

/** 读取浏览器预览模式下的位置配置。@returns 已校验的位置配置。 */
function readPreviewPositionConfig(): PetPositionConfig {
  try {
    const raw = localStorage.getItem(PET_POSITION_PREVIEW_KEY);
    if (!raw) return defaultPetPositionConfig();
    return parsePetPositionConfig(JSON.parse(raw));
  } catch {
    return defaultPetPositionConfig();
  }
}

/** 保存并广播浏览器预览模式下的位置配置。@param next 新位置配置。@returns 实际保存的配置。 */
function writePreviewPositionConfig(next: PetPositionConfig): PetPositionConfig {
  const clean = parsePetPositionConfig(next);
  try {
    localStorage.setItem(PET_POSITION_PREVIEW_KEY, JSON.stringify(clean));
  } catch {
    /* 浏览器受限存储下保持内存态可用。 */
  }
  window.dispatchEvent(new CustomEvent<PetPositionConfig>(PET_POSITION_EVENT, { detail: clean }));
  return clean;
}

/** 读取当前桌崽位置配置。@returns 位置配置快照。 */
export async function readPetPositionConfig(): Promise<PetPositionConfig> {
  if (isPetDesktop())
    return parsePetPositionConfig(await invoke<unknown>('get_desktop_pet_position'));
  return readPreviewPositionConfig();
}

/** 切换桌崽快捷定位锚点，桌面端会在桌宠已开启时立即移动窗口。
 * @param anchor 目标 5 点锚点之一。
 * @returns 更新后的位置配置快照。
 */
export async function savePetPositionAnchor(anchor: PetPositionAnchor): Promise<PetPositionConfig> {
  if (isPetDesktop())
    return parsePetPositionConfig(
      await invoke<unknown>('set_desktop_pet_position_anchor', { anchor }),
    );
  const current = readPreviewPositionConfig();
  return writePreviewPositionConfig({ ...current, anchor, lastPosition: null });
}

/** 切换是否记忆桌崽上次关闭的位置。
 * @param remember 是否启用位置记忆。
 * @returns 更新后的位置配置快照。
 */
export async function savePetRememberPosition(remember: boolean): Promise<PetPositionConfig> {
  if (isPetDesktop())
    return parsePetPositionConfig(
      await invoke<unknown>('set_desktop_pet_remember_position', { remember }),
    );
  const current = readPreviewPositionConfig();
  return writePreviewPositionConfig({ ...current, rememberLastPosition: remember });
}

/** 恢复桌崽默认位置配置（右下角 + 开启记忆上次关闭位置）。@returns 默认位置配置快照。 */
export async function resetPetPositionConfig(): Promise<PetPositionConfig> {
  if (isPetDesktop())
    return parsePetPositionConfig(await invoke<unknown>('reset_desktop_pet_position'));
  return writePreviewPositionConfig(defaultPetPositionConfig());
}

/** 订阅桌崽拖拽、关闭或弹框修改触发的位置配置更新。
 * @param onChange 收到新配置时的回调。
 * @returns 取消订阅函数。
 */
export async function watchPetPositionConfig(
  onChange: (config: PetPositionConfig) => void,
): Promise<() => void> {
  if (isPetDesktop()) {
    return listen<unknown>(PET_POSITION_EVENT, (event) => {
      onChange(parsePetPositionConfig(event.payload));
    });
  }
  const receive = (event: Event): void => {
    if (event instanceof CustomEvent) onChange(parsePetPositionConfig(event.detail));
  };
  window.addEventListener(PET_POSITION_EVENT, receive);
  return () => window.removeEventListener(PET_POSITION_EVENT, receive);
}
