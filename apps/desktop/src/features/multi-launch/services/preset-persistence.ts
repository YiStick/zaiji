/** @file 多开方案的读取、校验、旧配置无损迁移及旧键镜像同步。 */
import {
  isConfigLossGuardActive,
  readClientSetting,
  writeClientSetting,
} from '../../../shared/preferences/client-settings';
import type { LayoutSettings } from '../model/layout-types';
import type { MultiPreset, MultiPresetsStoreData } from '../model/preset-types';
import type { WindowProfile } from '../model/window-types';
import {
  defaultNewPresetLayout,
  defaultPresetLayout,
  sanitizeLayout,
} from './preset-layout-persistence';
import { defaultHeight, defaultWidth, loadWindowConfig, storageKey } from './window-config';

export { defaultNewPresetLayout, defaultPresetLayout, sanitizeLayout };

/** 多开方案在 client-settings 中的持久化键与旧版镜像键。 */
export const presetsStorageKey = 'zaiji-multi-presets-v1';
export const layoutStorageKey = 'pinganchong-multi-layout-v1';
export const monitorStorageKey = 'pinganchong-layout-monitor';

/** 读取当前底层设置指纹，在测试清理存储时自动失效内存缓存。@returns 组合指纹。 */
export function rawPresetsFingerprint(): string {
  return [
    readClientSetting(presetsStorageKey) ?? '',
    readClientSetting(storageKey) ?? '',
    readClientSetting(layoutStorageKey) ?? '',
    readClientSetting(monitorStorageKey) ?? '',
    isConfigLossGuardActive() ? '1' : '0',
  ].join('\u0000');
}

/** 校验方案内单个窗口字段并回退异常数值。
 * @param item 未受信任的窗口对象。
 * @returns 有效窗口配置或空值。
 */
export function parsePresetProfile(item: unknown): WindowProfile | null {
  if (typeof item !== 'object' || item === null || Array.isArray(item)) return null;
  const record = item as Record<string, unknown>;
  if (typeof record.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(record.id)) return null;
  if (
    record.accountId !== undefined &&
    record.accountId !== null &&
    (typeof record.accountId !== 'string' || !/^[0-9a-f-]{36}$/i.test(record.accountId))
  )
    return null;
  return {
    id: record.id,
    selected: record.selected !== false,
    title: typeof record.title === 'string' ? record.title.slice(0, 100) : '',
    accountId: typeof record.accountId === 'string' ? record.accountId : undefined,
    width:
      typeof record.width === 'number' &&
      Number.isInteger(record.width) &&
      record.width >= 320 &&
      record.width <= 7680
        ? record.width
        : defaultWidth,
    height:
      typeof record.height === 'number' &&
      Number.isInteger(record.height) &&
      record.height >= 200 &&
      record.height <= 4320
        ? record.height
        : defaultHeight,
    x:
      typeof record.x === 'number' &&
      Number.isInteger(record.x) &&
      record.x >= -16 &&
      record.x <= 32767
        ? record.x
        : 0,
    y:
      typeof record.y === 'number' &&
      Number.isInteger(record.y) &&
      record.y >= 0 &&
      record.y <= 32767
        ? record.y
        : 0,
  };
}

/** 读取旧版排列设置用于首次迁移。@returns 旧版排列设置或默认值。 */
function loadLegacyLayout(): LayoutSettings {
  try {
    return sanitizeLayout(JSON.parse(readClientSetting(layoutStorageKey) ?? 'null'));
  } catch {
    return { ...defaultPresetLayout };
  }
}

/** 从现有单套配置无损迁移为“默认方案”。@returns 初始方案仓库。 */
function migrateFromLegacy(): MultiPresetsStoreData {
  const legacyConfig = loadWindowConfig();
  const preset: MultiPreset = {
    id: 'preset-default',
    name: '默认方案',
    pinned: true,
    updatedAt: 1,
    profiles: legacyConfig.profiles,
    layout: loadLegacyLayout(),
    monitorId: readClientSetting(monitorStorageKey) ?? '',
  };
  return { version: 1, activeId: preset.id, presets: [preset] };
}

/** 解析多开方案仓库 JSON 字符串；缺失或损坏时返回 `null` 由调用方回退旧配置迁移。
 * @param raw `zaiji-multi-presets-v1` 原始 JSON 字符串。
 * @returns 有效方案仓库或 `null`。
 */
export function parsePresetStoreRaw(raw: string | null | undefined): MultiPresetsStoreData | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    const record = parsed as Record<string, unknown>;
    if (record.version !== 1 || !Array.isArray(record.presets) || record.presets.length === 0)
      return null;
    const presets: MultiPreset[] = [];
    const seen = new Set<string>();
    for (const entry of record.presets.slice(0, 20)) {
      if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) continue;
      const item = entry as Record<string, unknown>;
      const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 64) : '';
      const name =
        typeof item.name === 'string' && item.name.trim() ? item.name.trim().slice(0, 40) : '';
      if (!id || !name || seen.has(id) || !Array.isArray(item.profiles)) continue;
      seen.add(id);
      const profiles = item.profiles
        .map(parsePresetProfile)
        .filter((profile): profile is WindowProfile => profile !== null)
        .slice(0, 50);
      presets.push({
        id,
        name,
        description:
          typeof item.description === 'string' && item.description.trim()
            ? item.description.trim().slice(0, 120)
            : undefined,
        pinned: Boolean(item.pinned),
        updatedAt:
          typeof item.updatedAt === 'number' &&
          Number.isSafeInteger(item.updatedAt) &&
          item.updatedAt >= 0
            ? item.updatedAt
            : 0,
        profiles,
        layout: sanitizeLayout(item.layout),
        monitorId: typeof item.monitorId === 'string' ? item.monitorId.slice(0, 128) : '',
      });
    }
    if (presets.length === 0) return null;
    const activeId =
      typeof record.activeId === 'string' && seen.has(record.activeId)
        ? record.activeId
        : presets[0].id;
    return { version: 1, activeId, presets };
  } catch {
    return null;
  }
}

/** 解析已存储的方案仓库，缺失或损坏时安全回退旧配置迁移。@returns 有效方案仓库。 */
export function parseStoredPresets(): MultiPresetsStoreData {
  return parsePresetStoreRaw(readClientSetting(presetsStorageKey)) ?? migrateFromLegacy();
}

/** 同步当前方案到旧键，保障历史恢复、后台标题与既有兼容路径一致。
 * @param data 最新方案仓库。
 * @param root 共享游戏安装目录。
 * @returns 无返回值。
 */
export function syncLegacyMirror(data: MultiPresetsStoreData, root: string): void {
  const active = data.presets.find((item) => item.id === data.activeId) ?? data.presets[0];
  writeClientSetting(storageKey, JSON.stringify({ root, profiles: active.profiles }));
  writeClientSetting(layoutStorageKey, JSON.stringify(sanitizeLayout(active.layout)));
  writeClientSetting(monitorStorageKey, active.monitorId);
}
