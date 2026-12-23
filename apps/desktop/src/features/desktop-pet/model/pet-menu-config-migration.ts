/** @file 桌宠右键菜单老配置无损迁移与缺失项补齐纯函数。 */
import {
  legacyPetMenuItemIds,
  legacyPetModelMenuIds,
  petMenuItemIds,
} from '../../../shared/preferences/pet-settings-schema';
import type { PetMenuConfigItem, PetMenuItemId } from './pet-menu-config';

/** 旧版独立图鉴与形象切换默认文案集合，合并升级时平滑替换为「形象与模型」。 */
const LEGACY_MODEL_DEFAULT_LABELS = new Set<string>(['模型管理 / 图鉴', '切换已下载形象']);

/** 判断未知值是否为已登记的桌宠右键菜单项标识。@param value 未知输入。@returns 是否合法。 */
function isPetMenuItemId(value: unknown): value is PetMenuItemId {
  return typeof value === 'string' && petMenuItemIds.some((item) => item === value);
}

/** 判断是否为需要平滑合并的旧版多开菜单项标识。@param value 未知输入。@returns 是否旧项。 */
function isLegacyMultiLaunchId(value: unknown): boolean {
  return typeof value === 'string' && legacyPetMenuItemIds.some((item) => item === value);
}

/** 判断是否为需要合并进「形象与模型」的旧版图鉴菜单项标识。@param value 未知输入。@returns 是否旧项。 */
function isLegacyModelMenuId(value: unknown): boolean {
  return typeof value === 'string' && legacyPetModelMenuIds.some((item) => item === value);
}

/** 提取自定义模型/形象入口文案；若为空或命中旧默认文案则返回空值以升级为新版默认文案。@param raw 原始文案。@returns 保留的自定义文案或空值。 */
function resolveCustomModelLabel(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().slice(0, 32);
  if (!trimmed || LEGACY_MODEL_DEFAULT_LABELS.has(trimmed)) return null;
  return trimmed;
}

/** 补齐配置中缺失的条目：常规功能项插在收起/退出前，`multiFront` 优先插在 `multiLaunch` 之后。
 * @param items 已有条目列表。
 * @param seen 已收集标识集合。
 * @param defaultLabels 各菜单项默认文案表。
 * @returns 无返回值。
 */
function appendMissingMenuItems(
  items: PetMenuConfigItem[],
  seen: Set<PetMenuItemId>,
  defaultLabels: Readonly<Record<PetMenuItemId, string>>,
): void {
  const tailIds = new Set<PetMenuItemId>(['hide', 'quit']);
  const missingBody: PetMenuConfigItem[] = [];
  const missingTail: PetMenuConfigItem[] = [];
  for (const id of petMenuItemIds) {
    if (seen.has(id) || id === 'multiFront') continue;
    const entry: PetMenuConfigItem = { id, label: defaultLabels[id], visible: true };
    if (tailIds.has(id)) missingTail.push(entry);
    else missingBody.push(entry);
  }
  if (missingBody.length > 0) {
    const tailIndex = items.findIndex((item) => tailIds.has(item.id));
    if (tailIndex >= 0) items.splice(tailIndex, 0, ...missingBody);
    else items.push(...missingBody);
  }
  if (!seen.has('multiFront')) {
    const frontEntry: PetMenuConfigItem = {
      id: 'multiFront',
      label: defaultLabels.multiFront,
      visible: true,
    };
    const multiIndex = items.findIndex((item) => item.id === 'multiLaunch');
    if (multiIndex >= 0) {
      items.splice(multiIndex + 1, 0, frontEntry);
    } else {
      const tailIndex = items.findIndex((item) => tailIds.has(item.id));
      if (tailIndex >= 0) items.splice(tailIndex, 0, frontEntry);
      else items.push(frontEntry);
    }
  }
  for (const tailEntry of missingTail) {
    if (tailEntry.id === 'hide') {
      const quitIndex = items.findIndex((item) => item.id === 'quit');
      if (quitIndex >= 0) {
        items.splice(quitIndex, 0, tailEntry);
        continue;
      }
    }
    items.push(tailEntry);
  }
}

/**
 * 规范化原始菜单条目数组：无损合并旧双多开入口与旧图鉴/切换入口，保留首次出现顺序与显隐并集并补齐缺失项。
 * @param rawItems 持久化 JSON 中的原始条目数组。
 * @param defaultLabels 各菜单项默认文案表。
 * @returns 完整的规范 7 项菜单数组。
 */
export function normalizePetMenuItems(
  rawItems: readonly unknown[],
  defaultLabels: Readonly<Record<PetMenuItemId, string>>,
): PetMenuConfigItem[] {
  /** seen 去重；mergedMulti / mergedSwitch 保留首次出现顺序与显隐并集。 */
  const seen = new Set<PetMenuItemId>();
  const items: PetMenuConfigItem[] = [];
  let mergedMulti: PetMenuConfigItem | null = null;
  let mergedSwitch: PetMenuConfigItem | null = null;
  let hasCustomSwitchLabel = false;

  for (const entry of rawItems) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) continue;
    const candidate = entry as Record<string, unknown>;
    const visible = typeof candidate.visible === 'boolean' ? candidate.visible : true;
    if (isLegacyMultiLaunchId(candidate.id)) {
      if (seen.has('multiLaunch')) {
        if (mergedMulti) mergedMulti.visible = mergedMulti.visible || visible;
        continue;
      }
      mergedMulti = { id: 'multiLaunch', label: defaultLabels.multiLaunch, visible };
      seen.add('multiLaunch');
      items.push(mergedMulti);
      continue;
    }
    if (candidate.id === 'switch' || isLegacyModelMenuId(candidate.id)) {
      const customModelLabel = resolveCustomModelLabel(candidate.label);
      if (seen.has('switch')) {
        if (mergedSwitch) {
          mergedSwitch.visible = mergedSwitch.visible || visible;
          if (!hasCustomSwitchLabel && customModelLabel) {
            mergedSwitch.label = customModelLabel;
            hasCustomSwitchLabel = true;
          }
        }
        continue;
      }
      if (customModelLabel) hasCustomSwitchLabel = true;
      mergedSwitch = {
        id: 'switch',
        label: customModelLabel ?? defaultLabels.switch,
        visible,
      };
      seen.add('switch');
      items.push(mergedSwitch);
      continue;
    }
    if (!isPetMenuItemId(candidate.id) || seen.has(candidate.id)) continue;
    const customLabel =
      typeof candidate.label === 'string' && candidate.label.trim().length > 0
        ? candidate.label.trim().slice(0, 32)
        : defaultLabels[candidate.id];
    seen.add(candidate.id);
    items.push({ id: candidate.id, label: customLabel, visible });
  }

  appendMissingMenuItems(items, seen, defaultLabels);
  return items;
}
