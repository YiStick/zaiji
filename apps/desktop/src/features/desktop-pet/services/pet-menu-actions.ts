/** @file 桌宠菜单动作桥接，区分工作台、逢魔答题小窗、模型图鉴、隐藏桌宠和退出整个应用。 */
import { invoke } from '@tauri-apps/api/core';
import { isPetDesktop, writePetEnabled } from './pet-bridge';

/** 会由窗口桥接执行的工作台、逢魔答题、模型图鉴、多开窗口页、隐藏和退出动作。 */
export type PetMenuAction =
  'workbench' | 'fengmo' | 'gallery' | 'multiLaunchPage' | 'hide' | 'quit';

/** 桌宠右键直接触发的首选多开方案启停或前置动作。 */
export type PetPresetAction = 'start' | 'close' | 'front';

/** 桌宠委托主窗口执行多开方案启停或前置的事件名。 */
export const PET_PRESET_ACTION_EVENT = 'pet-multi-preset-action';

/** 主窗口向桌宠气泡回推多开执行反馈的事件名。 */
export const PET_PRESET_FEEDBACK_EVENT = 'pet-multi-preset-feedback';

/** 桌宠委托多开方案启停或前置的跨窗事件载荷。 */
export interface PetPresetActionPayload {
  /** 操作类型：一键启动/补启、一键关闭或窗口前置。 */
  readonly action: PetPresetAction;
  /** 目标多开方案稳定标识。 */
  readonly presetId: string;
}

/** 主窗口回推给桌宠气泡的反馈事件载荷。 */
export interface PetPresetFeedbackPayload {
  /** 提示级别：常规气泡或错误条。 */
  readonly level: 'info' | 'error';
  /** 面向用户的简洁中文反馈文案。 */
  readonly message: string;
}

/** 桌面端动作对应的原生 Tauri 命令表。 */
const desktopCommands: Record<Exclude<PetMenuAction, 'hide'>, string> = {
  workbench: 'open_pet_workbench',
  fengmo: 'open_pet_fengmo',
  gallery: 'open_pet_gallery',
  multiLaunchPage: 'open_pet_multi_launch',
  quit: 'quit_pingan_pet',
};

/** 网页模式下各导航动作对应的窗口事件表。 */
const webEvents: Record<Exclude<PetMenuAction, 'hide' | 'quit'>, string> = {
  workbench: 'open-workbench',
  fengmo: 'open-fengmo',
  gallery: 'open-desktop-pet',
  multiLaunchPage: 'open-multi-launch',
};

/**
 * 执行已选择的桌宠菜单动作，原生失败交给界面明确反馈。
 * @param action 用户选择的动作。
 * @returns 操作完成任务。
 */
export async function runPetMenuAction(action: PetMenuAction): Promise<void> {
  if (action === 'hide') {
    await writePetEnabled(false);
    return;
  }
  if (isPetDesktop()) {
    await invoke(desktopCommands[action]);
    return;
  }
  if (action === 'quit') throw new Error('请在桌面客户端中退出崽记');
  window.dispatchEvent(new Event(webEvents[action]));
}

/**
 * 静默委托主窗口执行首选多开方案一键启动、前置或关闭，不强行弹出主窗口。
 * @param action 启动、前置或关闭动作。
 * @param presetId 目标多开方案标识。
 * @returns 委托派发完成任务。
 */
export async function runPetPresetAction(action: PetPresetAction, presetId: string): Promise<void> {
  if (isPetDesktop()) {
    await invoke<void>('run_pet_preset_action', { action, presetId });
    return;
  }
  window.dispatchEvent(
    new CustomEvent<PetPresetActionPayload>(PET_PRESET_ACTION_EVENT, {
      detail: { action, presetId },
    }),
  );
}

/**
 * 由主窗口向桌宠气泡回推多开方案执行状态或失败原因；桌宠未开启时静默忽略。
 * @param level 提示级别。
 * @param message 中文反馈内容。
 * @returns 通知完成任务。
 */
export async function notifyPetPresetFeedback(
  level: 'info' | 'error',
  message: string,
): Promise<void> {
  /** cleaned 去除多余空白并截断至协议上限，防止超长原生报错被拒发。 */
  const cleaned = message.replace(/\s+/g, ' ').trim().slice(0, 240);
  if (!cleaned) return;
  if (isPetDesktop()) {
    await invoke<void>('notify_pet_preset_feedback', { level, message: cleaned });
    return;
  }
  window.dispatchEvent(
    new CustomEvent<PetPresetFeedbackPayload>(PET_PRESET_FEEDBACK_EVENT, {
      detail: { level, message: cleaned },
    }),
  );
}
