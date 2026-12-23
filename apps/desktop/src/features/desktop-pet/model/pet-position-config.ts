/** @file 桌崽屏幕位置设置的数据模型、5 点锚点定义与配置校验纯函数。 */

/** 桌崽在屏幕工作区中的 5 个快捷定位锚点，默认右下角。 */
export type PetPositionAnchor =
  'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center';

/** 桌崽上次关闭或拖动后的窗口外框坐标（单位：Windows 虚拟桌面物理像素）。 */
export interface PetSavedPosition {
  /** 窗口外框左上角物理横坐标（多屏左侧副屏允许负值）。 */
  readonly x: number;
  /** 窗口外框左上角物理纵坐标。 */
  readonly y: number;
}

/** 持久化的桌崽位置配置快照。 */
export interface PetPositionConfig {
  /** 快捷定位锚点，默认右下角。 */
  readonly anchor: PetPositionAnchor;
  /** 是否记忆桌崽上次关闭或拖动的位置，默认开启。 */
  readonly rememberLastPosition: boolean;
  /** 上次记录的窗口物理坐标；无记录或切换锚点后为 null。 */
  readonly lastPosition: PetSavedPosition | null;
}

/** 单个可视化选位锚点的展示元信息。 */
export interface PetPositionAnchorOption {
  /** 与 Rust 侧一致的 kebab-case 稳定标识。 */
  readonly id: PetPositionAnchor;
  /** 完整中文展示名。 */
  readonly label: string;
  /** 选位示意屏内的紧凑标签。 */
  readonly shortLabel: string;
}

/** 浏览器预览模式保存位置配置的独立存储键。 */
export const PET_POSITION_PREVIEW_KEY = 'yys-helper.desktop-pet-position';

/** 主窗口接收桌崽位置变更广播的统一事件名。 */
export const PET_POSITION_EVENT = 'desktop-pet-position';

/** 合法虚拟桌面坐标范围，拦截 Windows 最小化哨兵值（-32000）与异常数据。 */
const MIN_VALID_COORD = -20_000;
const MAX_VALID_COORD = 32_767;

/** 屏幕 5 点可视化选位器选项，按视觉网格顺序排列。 */
export const PET_POSITION_ANCHOR_OPTIONS: readonly PetPositionAnchorOption[] = [
  { id: 'top-left', label: '左上角', shortLabel: '左上' },
  { id: 'top-right', label: '右上角', shortLabel: '右上' },
  { id: 'center', label: '屏幕中间', shortLabel: '中间' },
  { id: 'bottom-left', label: '左下角', shortLabel: '左下' },
  { id: 'bottom-right', label: '右下角', shortLabel: '右下' },
];

/** 生成默认桌崽位置配置：右下角 + 开启记忆上次关闭位置。@returns 默认位置配置。 */
export function defaultPetPositionConfig(): PetPositionConfig {
  return {
    anchor: 'bottom-right',
    rememberLastPosition: true,
    lastPosition: null,
  };
}

/** 判断未知值是否为合法的 5 点位置锚点。@param value 未知输入。@returns 是否合法锚点。 */
export function isPetPositionAnchor(value: unknown): value is PetPositionAnchor {
  return (
    value === 'top-left' ||
    value === 'top-right' ||
    value === 'bottom-left' ||
    value === 'bottom-right' ||
    value === 'center'
  );
}

/** 校验并规范化可选的历史物理坐标点。@param value 未知输入。@returns 合法物理坐标或 null。 */
function parseSavedPosition(value: unknown): PetSavedPosition | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.x !== 'number' || typeof record.y !== 'number') return null;
  if (!Number.isFinite(record.x) || !Number.isFinite(record.y)) return null;
  const x = Math.round(record.x);
  const y = Math.round(record.y);
  if (x < MIN_VALID_COORD || x > MAX_VALID_COORD || y < MIN_VALID_COORD || y > MAX_VALID_COORD)
    return null;
  return { x, y };
}

/** 校验原生返回值或本地存储对象为合法的桌崽位置配置，损坏时回退默认值。
 * @param value 未知配置对象。
 * @returns 完整且合法的位置配置。
 */
export function parsePetPositionConfig(value: unknown): PetPositionConfig {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return defaultPetPositionConfig();
  const record = value as Record<string, unknown>;
  return {
    anchor: isPetPositionAnchor(record.anchor) ? record.anchor : 'bottom-right',
    rememberLastPosition:
      typeof record.rememberLastPosition === 'boolean' ? record.rememberLastPosition : true,
    lastPosition: parseSavedPosition(record.lastPosition),
  };
}

/** 解析锚点对应的中文展示名称。@param anchor 位置锚点。@returns 中文名称。 */
export function petPositionAnchorLabel(anchor: PetPositionAnchor): string {
  return PET_POSITION_ANCHOR_OPTIONS.find((item) => item.id === anchor)?.label ?? '右下角';
}
