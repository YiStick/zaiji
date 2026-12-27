/** @file 定义需要独立文件备份的界面设置白名单，阻止损坏缓存被迁移为默认配置。 */
import { isValidAccountKey } from '../identity/account-key';
import { pageDefinitions } from '../page-definitions';
import { validateAppUpdaterConfigPayload } from './app-updater-schema';
import {
  isValidLayoutSetting,
  isValidWindowProfileRecord,
  validateMultiPresetsPayload,
} from './multi-presets-schema';
import {
  validatePetDownloadSourcePayload,
  validatePetMenuConfigPayload,
} from './pet-settings-schema';
import { validateSoulRulePresetsPayload } from './soul-rule-presets-schema';

/** 与原生白名单保持一致；计时和账号资产不写入此配置文件。 */
export const clientSettingKeys = [
  'pinganchong-multi-v1',
  'pinganchong-multi-layout-v1',
  'pinganchong-window-frames-v1',
  'pinganchong-layout-monitor',
  'zaiji-binding-feedback-v1',
  'zaiji-soul-scoring-v1',
  'zaiji-soul-rule-presets-v1',
  'zaiji-multi-presets-v1',
  'zaiji-startup-page-v1',
  'zaiji-close-behavior-v1',
  'zaiji-primary-account-v1',
  'zaiji-pet-menu-config-v1',
  'zaiji-pet-download-source-v1',
  'zaiji-app-updater-v1',
] as const;

/** 文件只保存已有设置键及其原始字符串，不保存游戏登录缓存。 */
export interface ClientSettings {
  /** 固定文件版本，未知版本不能覆盖。 */
  version: 1;
  /** 各键保留原格式，由所属功能继续验证具体字段。 */
  values: Record<string, string>;
}

/** 校验迁移或保存的单项设置，格式损坏时保留原文并阻止写回默认值。
 * @param key 白名单中的设置名称。@param value 原始设置字符串。@returns 无返回值，失败时抛出错误。
 */
export function validateClientSetting(key: string, value: string): void {
  if (
    !clientSettingKeys.some((item) => item === key) ||
    new TextEncoder().encode(value).length > 262144
  )
    throw new Error('本机设置的名称或长度无效。');
  if (key === 'pinganchong-layout-monitor') return;
  if (key === 'zaiji-startup-page-v1') {
    if (!Object.prototype.hasOwnProperty.call(pageDefinitions, value))
      throw new Error('启动页设置无效。');
    return;
  }
  if (key === 'zaiji-close-behavior-v1') {
    if (value !== 'ask' && value !== 'minimize' && value !== 'quit')
      throw new Error('窗口关闭行为设置无效。');
    return;
  }
  if (key === 'zaiji-primary-account-v1') {
    if (!isValidAccountKey(value)) throw new Error('主玩号身份设置无效。');
    return;
  }
  /** parsed 保留未知类型；只验证存储结构，业务字段由原有解析器校验。 */
  const parsed: unknown = JSON.parse(value);
  if (key === 'zaiji-soul-scoring-v1') {
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      Array.isArray(parsed) ||
      !('version' in parsed) ||
      parsed.version !== 1
    )
      throw new Error('御魂评分配置格式或版本无效。');
  } else if (key === 'zaiji-soul-rule-presets-v1') {
    validateSoulRulePresetsPayload(parsed);
  } else if (key === 'zaiji-multi-presets-v1') {
    validateMultiPresetsPayload(parsed);
  } else if (key === 'zaiji-pet-menu-config-v1') {
    validatePetMenuConfigPayload(parsed);
  } else if (key === 'zaiji-pet-download-source-v1') {
    validatePetDownloadSourcePayload(parsed);
  } else if (key === 'zaiji-app-updater-v1') {
    validateAppUpdaterConfigPayload(parsed);
  } else if (key === 'zaiji-binding-feedback-v1') {
    if (!Array.isArray(parsed) || !parsed.every((item) => typeof item === 'string'))
      throw new Error('通知记录格式无效。');
  } else if (key === 'pinganchong-window-frames-v1') {
    if (!Array.isArray(parsed)) throw new Error('窗口边框缓存格式无效。');
  } else if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('多开设置格式无效。');
  } else if (key === 'pinganchong-multi-v1') {
    if (
      !('root' in parsed) ||
      typeof parsed.root !== 'string' ||
      !('profiles' in parsed) ||
      !Array.isArray(parsed.profiles) ||
      parsed.profiles.length > 50 ||
      !parsed.profiles.every(isValidWindowProfileRecord)
    )
      throw new Error('多开目录或窗口配置格式无效。');
  } else if (!isValidLayoutSetting(parsed, false)) {
    throw new Error('排列设置格式无效。');
  }
}

/**
 * 对仅旧版镜像前缀不满足新安全基线的历史设置项执行无损清洗自愈，其余校验错误原样抛出。
 * @param key 设置键名。
 * @param entry 原始设置字符串。
 * @returns 通过校验的原字符串或自愈后的字符串。
 */
export function sanitizeLegacySettingValue(key: string, entry: string): string {
  try {
    validateClientSetting(key, entry);
    return entry;
  } catch (error) {
    if (key === 'zaiji-app-updater-v1' || key === 'zaiji-pet-download-source-v1') {
      const parsed: unknown = JSON.parse(entry);
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        const healed = JSON.stringify({
          ...(parsed as Record<string, unknown>),
          mirrorPrefix: '',
        });
        validateClientSetting(key, healed);
        return healed;
      }
    }
    throw error;
  }
}

/** 验证原生文件返回值，不以类型断言代替边界验证。
 * @param value 原生返回的未知值。@returns 已校验的独立设置快照。
 */
export function parseClientSettings(value: unknown): ClientSettings {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('version' in value) ||
    value.version !== 1 ||
    !('values' in value) ||
    typeof value.values !== 'object' ||
    value.values === null ||
    Array.isArray(value.values)
  )
    throw new Error('本机设置文件格式或版本无效。');
  /** values 仅接收已验证的白名单条目；存量旧配置若仅镜像前缀不满足新安全基线则自动回退直连而不报废整份设置文件。 */
  const values: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value.values)) {
    if (typeof entry !== 'string') throw new Error('本机设置内容无效。');
    values[key] = sanitizeLegacySettingValue(key, entry);
  }
  return { version: 1, values };
}
