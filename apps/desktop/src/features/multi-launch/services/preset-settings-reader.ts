/** @file 从 client-settings 权威快照无副作用解析多开方案列表与共享游戏根目录，供独立窗口复用。 */
import { parseClientSettings } from '../../../shared/preferences/client-settings-schema';
import type { LayoutSettings } from '../model/layout-types';
import type { MultiPreset } from '../model/preset-types';
import type { WindowProfile } from '../model/window-types';
import {
  defaultPresetLayout,
  layoutStorageKey,
  monitorStorageKey,
  parsePresetProfile,
  parsePresetStoreRaw,
  presetsStorageKey,
  sanitizeLayout,
} from './preset-persistence';
import { storageKey } from './window-config';

/** 从客户端设置解析出的只读多开方案与游戏目录快照。 */
export interface PresetSettingsSnapshot {
  /** 当前激活的方案标识。 */
  readonly activeId: string;
  /** 已校验的多开方案列表（至少包含 1 套默认方案）。 */
  readonly presets: MultiPreset[];
  /** 所有方案共享的游戏安装根目录；未配置时为空串。 */
  readonly root: string;
}

/** 解析旧版多开配置键中的游戏目录与窗口列表。
 * @param raw `pinganchong-multi-v1` 原始 JSON 字符串。
 * @returns 已校验的游戏根目录与窗口列表。
 */
function parseLegacyWindowConfig(raw: string | null | undefined): {
  readonly root: string;
  readonly profiles: WindowProfile[];
} {
  if (!raw) return { root: '', profiles: [] };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
      return { root: '', profiles: [] };
    const record = parsed as Record<string, unknown>;
    const root = typeof record.root === 'string' ? record.root : '';
    const profiles = Array.isArray(record.profiles)
      ? record.profiles
          .map(parsePresetProfile)
          .filter((item): item is WindowProfile => item !== null)
          .slice(0, 50)
      : [];
    return { root, profiles };
  } catch {
    return { root: '', profiles: [] };
  }
}

/** 解析旧版排列设置键；缺失或损坏时返回默认网格排列。
 * @param raw `pinganchong-multi-layout-v1` 原始 JSON 字符串。
 * @returns 安全的排列设置。
 */
function parseLegacyLayout(raw: string | null | undefined): LayoutSettings {
  if (!raw) return { ...defaultPresetLayout };
  try {
    return sanitizeLayout(JSON.parse(raw));
  } catch {
    return { ...defaultPresetLayout };
  }
}

/** 从白名单设置键值表中无副作用解析多开方案与共享游戏目录。
 * @param values `client-settings` 的键值表。
 * @returns 可直接用于独立窗口展示与状态查询的多开方案快照。
 */
export function parsePresetSettingsValues(
  values: Readonly<Record<string, string | null | undefined>>,
): PresetSettingsSnapshot {
  const legacy = parseLegacyWindowConfig(values[storageKey]);
  const parsed = parsePresetStoreRaw(values[presetsStorageKey]);
  if (parsed) return { activeId: parsed.activeId, presets: parsed.presets, root: legacy.root };
  const monitorId =
    typeof values[monitorStorageKey] === 'string' ? values[monitorStorageKey].slice(0, 128) : '';
  const preset: MultiPreset = {
    id: 'preset-default',
    name: '默认方案',
    pinned: true,
    updatedAt: 1,
    profiles: legacy.profiles,
    layout: parseLegacyLayout(values[layoutStorageKey]),
    monitorId,
  };
  return { activeId: preset.id, presets: [preset], root: legacy.root };
}

/** 校验并解析 `get_client_settings` 原生命令返回值中的多开方案快照。
 * @param rawSettings 原生命令返回的未知对象。
 * @returns 已校验的多开方案列表与共享游戏根目录。
 */
export function parsePresetSettingsFromClientSettings(
  rawSettings: unknown,
): PresetSettingsSnapshot {
  const settings = parseClientSettings(rawSettings);
  return parsePresetSettingsValues(settings.values);
}
