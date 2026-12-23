/** @file 保存桌宠形象并同步主窗口与桌宠窗口，支持动态标识及未选中空态。 */
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { isPetCharacterId, type PetCharacterId } from '../model/pet-catalog';
import { isPetDesktop } from './pet-bridge';

/** 预览只保存形象编号，与原有桌宠开关键分别管理。 */
const characterKey = 'yys-helper.desktop-pet-character';
/** 原生及浏览器共用的形象更新事件名称。 */
const characterEvent = 'desktop-pet-character';

/**
 * 校验原生或缓存中的形象值，空串或 `null` 视为尚未选中任何模型。
 * @param value 未知来源值。
 * @returns 合法形象编号或 `null`。
 */
function parseStoredCharacter(value: unknown): PetCharacterId | null {
  if (value === null || value === '') return null;
  if (!isPetCharacterId(value)) throw new Error('桌宠形象配置无效，请重新选择');
  return value;
}

/**
 * 读取已保存的形象；0 随包模式下允许返回 `null` 表示尚未安装或未启用任何模型。
 * @returns 经过校验的形象编号或 `null`。
 */
export async function readPetCharacter(): Promise<PetCharacterId | null> {
  /** value 来自原生设置或浏览器存储，不能直接当成可信编号。 */
  const value: unknown = isPetDesktop()
    ? await invoke('get_desktop_pet_character')
    : localStorage.getItem(characterKey);
  return parseStoredCharacter(value);
}

/**
 * 保存并广播用户选择，不改变桌宠开关；传入 `null` 表示清空当前启用形象。
 * @param character 合法形象编号或 `null`。
 * @returns 实际保存的编号或 `null`。
 */
export async function writePetCharacter(
  character: PetCharacterId | null,
): Promise<PetCharacterId | null> {
  if (character !== null && !isPetCharacterId(character)) throw new Error('桌宠形象标识无效');
  /** serialized 在原生命令与事件中以空串表达未选中态。 */
  const serialized = character ?? '';
  if (isPetDesktop()) {
    const value: unknown = await invoke('set_desktop_pet_character', { character: serialized });
    if (value !== serialized || (value !== '' && !isPetCharacterId(value)))
      throw new Error('桌宠形象保存结果无效');
    return value === '' ? null : value;
  }
  if (character === null) localStorage.removeItem(characterKey);
  else localStorage.setItem(characterKey, character);
  window.dispatchEvent(new CustomEvent<string>(characterEvent, { detail: serialized }));
  return character;
}

/**
 * 订阅形象变化并忽略非法负载；空串会转换为 `null` 通知界面进入空态。
 * @param update 接收已验证的选择。
 * @returns 取消订阅方法。
 */
export async function watchPetCharacter(
  update: (character: PetCharacterId | null) => void,
): Promise<() => void> {
  /** 统一验证跨窗口载荷，合法时通知订阅者。@param payload 未知负载。@returns 无返回值。 */
  function handle(payload: unknown): void {
    if (payload === '') update(null);
    else if (isPetCharacterId(payload)) update(payload);
  }
  if (isPetDesktop()) return listen<unknown>(characterEvent, (event) => handle(event.payload));
  /** 接收同页面中的预览更新。@param event 浏览器自定义事件。@returns 无返回值。 */
  function receive(event: Event): void {
    if (event instanceof CustomEvent) handle(event.detail);
  }
  window.addEventListener(characterEvent, receive);
  return () => window.removeEventListener(characterEvent, receive);
}
