/** @file 多开方案的外部订阅仓库与增删改查操作，支持跨页面实时同步。 */
import { readClientSetting, writeClientSetting } from '../../../shared/preferences/client-settings';
import type { LayoutSettings } from '../model/layout-types';
import type { MultiPreset, MultiPresetsStoreData } from '../model/preset-types';
import {
  defaultNewPresetLayout,
  parseStoredPresets,
  presetsStorageKey,
  rawPresetsFingerprint,
  sanitizeLayout,
  syncLegacyMirror,
} from './preset-persistence';
import {
  createWindowProfile,
  defaultHeight,
  defaultWidth,
  loadWindowConfig,
  storageKey,
} from './window-config';

export { presetsStorageKey, sanitizeLayout } from './preset-persistence';

/** 订阅者集合与快照缓存，确保 useSyncExternalStore 引用稳定。 */
const listeners = new Set<() => void>();
let cachedRaw = '';
let cachedData: MultiPresetsStoreData | null = null;
let cachedRootRaw = '';
let cachedRoot = '';

/** 通知所有订阅者重新读取方案与根目录快照。@returns 无返回值。 */
function emitChange(): void {
  listeners.forEach((listener) => listener());
}

/** 读取共享的游戏安装根目录，跨全部方案共用。@returns 已保存目录或空字符串。 */
export function readSharedGameRoot(): string {
  const raw = readClientSetting(storageKey) ?? '';
  if (raw === cachedRootRaw && cachedData !== null) return cachedRoot;
  cachedRootRaw = raw;
  cachedRoot = loadWindowConfig().root;
  return cachedRoot;
}

/** 保存共享的游戏安装根目录，并同步当前激活方案的旧键镜像。@param root 校验通过的目录。@returns 无返回值。 */
export function writeSharedGameRoot(root: string): void {
  const data = readPresetsStore();
  const active = data.presets.find((item) => item.id === data.activeId) ?? data.presets[0];
  writeClientSetting(storageKey, JSON.stringify({ root, profiles: active.profiles }));
  cachedRoot = root;
  cachedRootRaw = readClientSetting(storageKey) ?? '';
  cachedRaw = rawPresetsFingerprint();
  emitChange();
}

/** 读取稳定引用的方案仓库快照，供 useSyncExternalStore 使用。@returns 当前方案仓库。 */
export function readPresetsStore(): MultiPresetsStoreData {
  const fingerprint = rawPresetsFingerprint();
  if (cachedData && fingerprint === cachedRaw) return cachedData;
  cachedData = parseStoredPresets();
  cachedRaw = fingerprint;
  return cachedData;
}

/** 订阅方案仓库与共享根目录变化。@param listener 变更回调。@returns 取消订阅函数。 */
export function subscribePresets(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 写入完整方案仓库并同步旧键镜像，写错显式抛出由上层提示。@param next 新方案仓库。@returns 无返回值。 */
export function commitPresetsStore(next: MultiPresetsStoreData): void {
  const root = readSharedGameRoot();
  writeClientSetting(presetsStorageKey, JSON.stringify(next));
  syncLegacyMirror(next, root);
  cachedData = next;
  cachedRaw = rawPresetsFingerprint();
  cachedRootRaw = readClientSetting(storageKey) ?? '';
  emitChange();
}

/** 切换当前活动方案，不关闭正在运行的窗口。@param id 目标方案标识。@returns 无返回值。 */
export function selectPreset(id: string): void {
  const current = readPresetsStore();
  if (current.activeId === id || !current.presets.some((item) => item.id === id)) return;
  commitPresetsStore({ ...current, activeId: id });
}

/** 更新指定方案内容并刷新更新时间。@param id 方案标识。@param updater 纯转换函数。@returns 无返回值。 */
export function updatePreset(id: string, updater: (preset: MultiPreset) => MultiPreset): void {
  const current = readPresetsStore();
  let changed = false;
  const presets = current.presets.map((item) => {
    if (item.id !== id) return item;
    changed = true;
    const next = updater(item);
    return { ...next, id: item.id, layout: sanitizeLayout(next.layout), updatedAt: Date.now() };
  });
  if (changed) commitPresetsStore({ ...current, presets });
}

/** 更新当前激活方案。@param updater 纯转换函数。@returns 无返回值。 */
export function updateActivePreset(updater: (preset: MultiPreset) => MultiPreset): void {
  updatePreset(readPresetsStore().activeId, updater);
}

/** 新建独立方案并切为当前方案；最多保存 20 套。
 * @param options 新方案名称、备注、窗口数量及初始排列。
 * @returns 新创建的方案；超出上限时抛出错误。
 */
export function createPreset(options: {
  readonly name: string;
  readonly description?: string;
  readonly windowCount?: number;
  readonly width?: number;
  readonly height?: number;
  readonly layout?: LayoutSettings;
  readonly monitorId?: string;
}): MultiPreset {
  const current = readPresetsStore();
  if (current.presets.length >= 20) throw new Error('最多可保存 20 套多开方案。');
  const name = options.name.trim().slice(0, 40);
  if (!name) throw new Error('请输入方案名称。');
  const count = Math.max(1, Math.min(50, Math.round(options.windowCount ?? 2)));
  const width = options.width ?? defaultWidth;
  const height = options.height ?? defaultHeight;
  const active = current.presets.find((item) => item.id === current.activeId) ?? current.presets[0];
  const preset: MultiPreset = {
    id: crypto.randomUUID(),
    name,
    description: options.description?.trim().slice(0, 120) || undefined,
    pinned: false,
    updatedAt: Date.now(),
    profiles: Array.from({ length: count }, () => ({ ...createWindowProfile(), width, height })),
    layout: sanitizeLayout(options.layout ?? defaultNewPresetLayout),
    monitorId: options.monitorId ?? active.monitorId,
  };
  commitPresetsStore({ ...current, activeId: preset.id, presets: [...current.presets, preset] });
  return preset;
}

/** 另存为/复制已有方案；保留稳定窗口标识以复用实例目录和进程状态。
 * @param sourceId 源方案标识。
 * @param name 新方案名称，留空时自动加“副本”后缀。
 * @param description 可选新场景备注；未传入时沿用原方案备注。
 * @returns 新方案或未找到源方案时返回空。
 */
export function duplicatePreset(
  sourceId: string,
  name?: string,
  description?: string,
): MultiPreset | null {
  const current = readPresetsStore();
  if (current.presets.length >= 20) throw new Error('最多可保存 20 套多开方案。');
  const source = current.presets.find((item) => item.id === sourceId);
  if (!source) return null;
  const resolvedName = (name?.trim() || `${source.name} 副本`).slice(0, 40);
  const resolvedDescription =
    description !== undefined ? description.trim().slice(0, 120) || undefined : source.description;
  const preset: MultiPreset = {
    ...source,
    id: crypto.randomUUID(),
    name: resolvedName,
    description: resolvedDescription,
    pinned: false,
    updatedAt: Date.now(),
    profiles: source.profiles.map((profile) => ({ ...profile })),
    layout: { ...source.layout },
  };
  commitPresetsStore({ ...current, activeId: preset.id, presets: [...current.presets, preset] });
  return preset;
}

/** 重命名方案并可选更新场景备注。@param id 方案标识。@param name 新名称。@param description 可选备注。@returns 无返回值。 */
export function renamePreset(id: string, name: string, description?: string): void {
  const trimmed = name.trim().slice(0, 40);
  if (!trimmed) throw new Error('请输入方案名称。');
  updatePreset(id, (preset) => ({
    ...preset,
    name: trimmed,
    description:
      description !== undefined
        ? description.trim().slice(0, 120) || undefined
        : preset.description,
  }));
}

/** 切换方案置顶/常用状态，工作台实时重排。@param id 方案标识。@returns 无返回值。 */
export function togglePresetPinned(id: string): void {
  updatePreset(id, (preset) => ({ ...preset, pinned: !preset.pinned }));
}

/** 删除方案；至少保留 1 套方案不可删空。@param id 待删除方案标识。@returns 是否成功删除。 */
export function deletePreset(id: string): boolean {
  const current = readPresetsStore();
  if (current.presets.length <= 1) return false;
  const remaining = current.presets.filter((item) => item.id !== id);
  if (remaining.length === current.presets.length) return false;
  const activeId = current.activeId === id ? remaining[0].id : current.activeId;
  commitPresetsStore({ ...current, activeId, presets: remaining });
  return true;
}
