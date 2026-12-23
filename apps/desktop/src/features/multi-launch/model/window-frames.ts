/** @file 以实测标题栏和边框补齐未启动窗口的完整占位，不把历史记录当作实时位置。 */
import type { EstimatedWindowFrame, Geometry } from './layout-types';
import type { WindowProfile } from './window-types';

/** 纯享模式无标题栏与无边框时的零装饰常量。 */
export const ZERO_WINDOW_FRAME: Readonly<Omit<WindowFrame, 'id' | 'monitorId'>> = {
  extraWidth: 0,
  extraHeight: 0,
  borderLeft: 0,
  borderRight: 0,
  borderTop: 0,
  borderBottom: 0,
};

/** 装饰及可见外框的物理像素边界；与原生排列允许范围保持一致。 */
export const windowFrameLimits = {
  /** 标题栏与边框合计增量，以及允许共享的单边细边框。 */
  decoration: 512,
  border: 16,
  /** 最近保存的实例/显示器组合数，以及完整外框宽高上限。 */
  records: 50,
  width: 8192,
  height: 4832,
} as const;

/** 可持久化的窗口装饰；全部尺寸为物理像素，不包含游戏内容。 */
export interface WindowFrame {
  /** 实例和测量时的显示器；缺失显示器兼容旧后端。 */ id: string;
  monitorId: string;
  /** 完整可见尺寸相对客户区的增量，顶部包含标题栏。 */ extraWidth: number;
  extraHeight: number;
  /** 仅允许重叠的细边框，不包含标题区域。 */ borderLeft: number;
  borderRight: number;
  borderTop: number;
  borderBottom: number;
}

/** 从外部测量中提取可信的装饰尺寸，拒绝异常客户区和边框。
 * @param value 原生命令返回的未知数据。
 * @returns 校验通过的实时几何数据；无效时返回假。
 */
export function isWindowGeometry(value: unknown): value is Geometry {
  if (typeof value !== 'object' || value === null) return false;
  /** item 保留未知字段，检查后才允许作为原生几何使用。 */
  const item = value as Record<string, unknown>;
  if (typeof item.id !== 'string' || !item.id) return false;
  if (item.monitor_id !== undefined && typeof item.monitor_id !== 'string') return false;
  if (item.maximized !== undefined && typeof item.maximized !== 'boolean') return false;
  if (!Number.isInteger(item.border_left) || !Number.isInteger(item.border_right)) return false;
  /** key 逐项验证坐标、外框和客户区字段，不接受字符串或非整数。 */
  for (const key of ['left', 'top', 'width', 'height', 'client_width', 'client_height']) {
    if (!Number.isSafeInteger(item[key])) return false;
  }
  /** extraWidth、extraHeight 只保留标题栏和边框，排除最小化或异常外框。 */
  const extraWidth = Number(item.width) - Number(item.client_width);
  const extraHeight = Number(item.height) - Number(item.client_height);
  if (Number(item.client_width) < 1 || Number(item.client_height) < 1) return false;
  if (
    Number(item.width) > windowFrameLimits.width ||
    Number(item.height) > windowFrameLimits.height
  )
    return false;
  if (
    extraWidth < 0 ||
    extraWidth > windowFrameLimits.decoration ||
    extraHeight < 0 ||
    extraHeight > windowFrameLimits.decoration
  )
    return false;
  if (Number(item.border_left) + Number(item.border_right) > extraWidth) return false;
  if (Number(item.border_top ?? 0) + Number(item.border_bottom ?? 0) > extraHeight) return false;
  return ['border_left', 'border_right', 'border_top', 'border_bottom'].every((key) => {
    /** border 兼容旧后端未提供的上下细边框。 */
    const border = item[key] ?? 0;
    return (
      Number.isInteger(border) && Number(border) >= 0 && Number(border) <= windowFrameLimits.border
    );
  });
}

/** 合并新测量并保留最近五十个实例/显示器组合；关闭窗口不会清掉其装饰尺寸。
 * @param previous 上次有效记录，顺序为由旧到新。
 * @param geometries 当前实时测量，不含已经关闭的窗口。
 * @returns 不包含坐标、标题或客户区尺寸的装饰记录。
 */
export function rememberWindowFrames(
  previous: WindowFrame[],
  geometries: Geometry[],
): WindowFrame[] {
  /** frames 是本轮独立副本，避免更改 React 状态。 */
  let frames = [...previous];
  /** item 为已校验的当前窗口，monitorId 将相同实例在不同屏幕的装饰分开记录。 */
  for (const item of geometries.filter(isWindowGeometry)) {
    /** 最大化态外框贴合工作区且细边框归零，不覆盖常规窗口的装饰缓存。 */
    if (item.maximized) continue;
    const extraWidth = item.width - item.client_width;
    const extraHeight = item.height - item.client_height;
    /** 纯享模式无标题栏与无边框（0×0 装饰）不覆盖常规窗口缓存。 */
    if (extraWidth === 0 && extraHeight === 0) continue;
    const monitorId = item.monitor_id ?? '';
    frames = frames.filter((frame) => frame.id !== item.id || frame.monitorId !== monitorId);
    frames.push({
      id: item.id,
      monitorId,
      extraWidth,
      extraHeight,
      borderLeft: item.border_left,
      borderRight: item.border_right,
      borderTop: item.border_top ?? 0,
      borderBottom: item.border_bottom ?? 0,
    });
  }
  return frames.slice(-windowFrameLimits.records);
}

/** 为配置匹配同屏实测装饰，未启动的新窗口借用最近同屏窗口的装饰。
 * @param profiles 完整窗口配置，宽高始终是设定客户区。
 * @param frames 历史装饰记录，由旧到新。
 * @param monitorId 目标显示器，不跨屏套用不同 DPI 的记录。
 * @returns 按窗口标识索引的装饰提示；尚无测量的显示器保持缺失。
 */
export function windowFrameHints(
  profiles: WindowProfile[],
  frames: WindowFrame[],
  monitorId?: string,
): Record<string, WindowFrame> {
  /** candidates 优先最新同屏记录；无屏幕字段时仅兼容旧后端。 */
  const candidates = frames
    .filter((frame) => !monitorId || !frame.monitorId || frame.monitorId === monitorId)
    .reverse();
  /** hints 为每个配置生成装饰提示；profile 是本次计划中的窗口。 */
  const hints: Record<string, WindowFrame> = {};
  for (const profile of profiles) {
    /** frame 优先沿用自身测量，首次启动则借用同屏最近测量。 */
    const frame = candidates.find((item) => item.id === profile.id) ?? candidates[0];
    if (frame) hints[profile.id] = frame;
  }
  return hints;
}

/** 校验后端返回的显示器默认装饰估算是否落在合法物理像素范围内。
 * @param value 未知来源的装饰估算对象。
 * @returns 校验通过时收窄为合法装饰结构。
 */
function isValidEstimatedFrame(value: unknown): value is EstimatedWindowFrame {
  if (typeof value !== 'object' || value === null) return false;
  /** item 逐项校验非负整数与物理像素边界，避免异常值破坏预览。 */
  const item = value as Record<string, unknown>;
  const extraWidth = item.extraWidth;
  const extraHeight = item.extraHeight;
  const borderLeft = item.borderLeft;
  const borderRight = item.borderRight;
  const borderTop = item.borderTop;
  const borderBottom = item.borderBottom;
  if (
    typeof extraWidth !== 'number' ||
    typeof extraHeight !== 'number' ||
    typeof borderLeft !== 'number' ||
    typeof borderRight !== 'number' ||
    typeof borderTop !== 'number' ||
    typeof borderBottom !== 'number'
  ) {
    return false;
  }
  if (
    !Number.isInteger(extraWidth) ||
    !Number.isInteger(extraHeight) ||
    extraWidth < 0 ||
    extraWidth > windowFrameLimits.decoration ||
    extraHeight < 0 ||
    extraHeight > windowFrameLimits.decoration
  ) {
    return false;
  }
  const borders = [borderLeft, borderRight, borderTop, borderBottom];
  if (
    !borders.every(
      (edge) => Number.isInteger(edge) && edge >= 0 && edge <= windowFrameLimits.border,
    )
  ) {
    return false;
  }
  return borderLeft + borderRight <= extraWidth && borderTop + borderBottom <= extraHeight;
}

/** 估算尚无实测装饰的显示器默认标题栏占位，避免新屏预览漏算标题栏高度。
 * @param screen 目标显示器物理分辨率及可选的原生 DPI 装饰估算。
 * @returns 优先返回后端实测 DPI 估算；缺失时按分辨率保守推算标题栏增量。
 */
export function estimateMonitorFrame(screen?: {
  readonly screen_width: number;
  readonly screen_height: number;
  readonly estimated_frame?: EstimatedWindowFrame;
}): Omit<WindowFrame, 'id' | 'monitorId'> {
  if (isValidEstimatedFrame(screen?.estimated_frame)) {
    return {
      extraWidth: screen.estimated_frame.extraWidth,
      extraHeight: screen.estimated_frame.extraHeight,
      borderLeft: screen.estimated_frame.borderLeft,
      borderRight: screen.estimated_frame.borderRight,
      borderTop: screen.estimated_frame.borderTop,
      borderBottom: screen.estimated_frame.borderBottom,
    };
  }
  /** longEdge 近似识别 100%/125%/150% 常见桌面缩放，仅估算顶部标题栏高度。 */
  const longEdge = Math.max(screen?.screen_width ?? 1920, screen?.screen_height ?? 1080);
  const scale = longEdge >= 3200 ? 1.5 : longEdge >= 2400 ? 1.25 : 1;
  return {
    extraWidth: 0,
    extraHeight: Math.round(32 * scale),
    borderLeft: 0,
    borderRight: 0,
    borderTop: 0,
    borderBottom: 0,
  };
}

/** 为预览增加装饰占位，同时单独保存原客户区，避免文案显示成外框尺寸。
 * @param profiles 原始设定；已有临时边框的调用方仍可兼容。
 * @param hints 同屏装饰提示。
 * @param geometries 实时外框优先于任何历史估算。
 * @param fallback 未命中同屏缓存时使用的默认装饰估算，不写入原生提示。
 * @returns 仅用于预览的配置副本，不修改持久窗口设置。
 */
export function framedProfiles(
  profiles: WindowProfile[],
  hints: Record<string, WindowFrame>,
  geometries: Record<string, Geometry>,
  fallback?: Omit<WindowFrame, 'id' | 'monitorId'>,
): WindowProfile[] {
  /** profile 始终保留持久化的客户区，返回副本才叠加外框。 */
  return profiles.map((profile) => {
    /** actual 是非最大化态的实时几何；最大化窗口在计划预览中沿用设定尺寸与装饰估算。 */
    const rawActual = geometries[profile.id];
    const actual = rawActual?.maximized ? undefined : rawActual;
    const frame = hints[profile.id] ?? fallback;
    if (!actual && !frame) return profile;
    return {
      ...profile,
      clientWidth: profile.width,
      clientHeight: profile.height,
      width: actual?.width ?? profile.width + frame!.extraWidth,
      height: actual?.height ?? profile.height + frame!.extraHeight,
      borderLeft: actual?.border_left ?? frame!.borderLeft,
      borderRight: actual?.border_right ?? frame!.borderRight,
      borderTop: actual?.border_top ?? frame?.borderTop ?? 0,
      borderBottom: actual?.border_bottom ?? frame?.borderBottom ?? 0,
    };
  });
}
