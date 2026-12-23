/** @file 桌宠右键菜单解耦配置模型，提供默认条目、旧版配置无损合并以及显隐排序纯函数。 */
import { petMenuItemIds } from '../../../shared/preferences/pet-settings-schema';
import { normalizePetMenuItems } from './pet-menu-config-migration';

/** 桌宠右键菜单允许配置的稳定条目编号。 */
export type PetMenuItemId = (typeof petMenuItemIds)[number];

/** 桌宠右键菜单单个配置项。 */
export interface PetMenuConfigItem {
  /** 稳定动作标识。 */
  id: PetMenuItemId;
  /** 菜单展示文案。 */
  label: string;
  /** 是否在桌宠右键菜单中显示。 */
  visible: boolean;
}

/** 持久化的桌宠右键菜单配置快照。 */
export interface PetMenuConfig {
  /** 固定结构版本号。 */
  version: 1;
  /** 按展示顺序排列的菜单项列表。 */
  items: PetMenuConfigItem[];
}

/** 本机独立设置中保存桌宠右键菜单配置的白名单键名。 */
export const PET_MENU_CONFIG_KEY = 'zaiji-pet-menu-config-v1';

/** 主窗口与桌宠独立窗口间同步菜单配置的事件名。 */
export const PET_MENU_CONFIG_EVENT = 'pet-menu-config-changed';

/** 默认菜单项文案表，供新安装、老配置迁移与补齐新增项时使用。 */
export const PET_MENU_DEFAULT_LABELS: Readonly<Record<PetMenuItemId, string>> = {
  workbench: '打开工作台',
  fengmo: '逢魔答题小窗',
  switch: '形象与模型',
  multiLaunch: '一键启停多开',
  multiFront: '前置多开窗口',
  hide: '暂时收起桌宠',
  quit: '退出崽记',
};

/** 生成默认桌宠右键菜单配置副本，所有条目默认可见且按推荐顺序排列。@returns 默认配置。 */
export function defaultPetMenuConfig(): PetMenuConfig {
  return {
    version: 1,
    items: petMenuItemIds.map((id) => ({
      id,
      label: PET_MENU_DEFAULT_LABELS[id],
      visible: true,
    })),
  };
}

/**
 * 解析持久化 JSON 为完整 7 项菜单配置；无损合并旧双多开与旧图鉴/切换入口，自动补齐 `multiFront`，损坏回退默认。
 * @param raw 原始 JSON 字符串或空值。
 * @returns 完整且顺序有效的菜单配置。
 */
export function parsePetMenuConfig(raw: string | null | undefined): PetMenuConfig {
  if (!raw) return defaultPetMenuConfig();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      Array.isArray(parsed) ||
      !('version' in parsed) ||
      parsed.version !== 1 ||
      !('items' in parsed) ||
      !Array.isArray(parsed.items)
    )
      return defaultPetMenuConfig();
    return {
      version: 1,
      items: normalizePetMenuItems(parsed.items, PET_MENU_DEFAULT_LABELS),
    };
  } catch {
    return defaultPetMenuConfig();
  }
}

/** 序列化桌宠右键菜单配置为规范 7 项 JSON。@param config 已规范化配置。@returns JSON 字符串。 */
export function serializePetMenuConfig(config: PetMenuConfig): string {
  return JSON.stringify({
    version: 1,
    items: config.items.map((item) => ({
      id: item.id,
      label: item.label,
      visible: item.visible,
    })),
  });
}

/** 切换指定菜单项的可见状态。@param config 当前配置。@param id 目标标识。@param visible 可选显式值。@returns 新配置。 */
export function togglePetMenuItem(
  config: PetMenuConfig,
  id: PetMenuItemId,
  visible?: boolean,
): PetMenuConfig {
  return {
    version: 1,
    items: config.items.map((item) =>
      item.id === id ? { ...item, visible: visible ?? !item.visible } : item,
    ),
  };
}

/** 上移或下移指定菜单项一位，越界时保持原样。@param config 当前配置。@param id 目标标识。@param direction 方向。@returns 新配置。 */
export function movePetMenuItem(
  config: PetMenuConfig,
  id: PetMenuItemId,
  direction: 'up' | 'down',
): PetMenuConfig {
  const index = config.items.findIndex((item) => item.id === id);
  if (index < 0) return config;
  const target = direction === 'up' ? index - 1 : index + 1;
  if (target < 0 || target >= config.items.length) return config;
  const next = [...config.items];
  [next[index], next[target]] = [next[target], next[index]];
  return { version: 1, items: next };
}

/** 按新编号列表重排菜单项，保留原有标签与显隐状态。@param config 当前配置。@param orderedIds 新顺序数组。@returns 新配置。 */
export function reorderPetMenuItems(
  config: PetMenuConfig,
  orderedIds: readonly PetMenuItemId[],
): PetMenuConfig {
  const lookup = new Map(config.items.map((item) => [item.id, item]));
  const items: PetMenuConfigItem[] = [];
  for (const id of orderedIds) {
    const existing = lookup.get(id);
    if (existing) {
      items.push(existing);
      lookup.delete(id);
    }
  }
  lookup.forEach((remaining) => items.push(remaining));
  return { version: 1, items };
}
