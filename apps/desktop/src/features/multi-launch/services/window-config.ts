/** @file 验证和恢复多开窗口的本地配置。 */
import {
  isConfigLossGuardActive,
  readClientSetting,
} from '../../../shared/preferences/client-settings';
import type { WindowProfile } from '../model/window-types';

/** 保存的界面配置，不含账号密码和登录状态。 */
export interface Saved {
  /** 玩家选择并验证过的游戏目录。 */ root: string;
  /** 各独立窗口的设置。 */ profiles: WindowProfile[];
}
/** 配置的本地存储键。 */
export const storageKey = 'pinganchong-multi-v1';
/** 新建窗口和缺失尺寸配置统一使用的默认游戏画面宽高。 */
export const defaultWidth = 1280;
export const defaultHeight = 720;

/** 创建一个已勾选的常规窗口配置。@returns 带独立标识的未绑定窗口。 */
export function createWindowProfile(): WindowProfile {
  return {
    id: crypto.randomUUID(),
    selected: true,
    title: '',
    width: defaultWidth,
    height: defaultHeight,
    x: 0,
    y: 0,
  };
}

/** 验证本地配置并兼容较早版本，损坏的标识不予恢复。
 * @param value 未受信任的存储值。
 * @returns 有效配置，或空值。
 */
function parseProfile(value: unknown): WindowProfile | null {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('id' in value) ||
    typeof value.id !== 'string' ||
    !/^[0-9a-f-]{36}$/i.test(value.id)
  )
    return null;
  /** record 中各字段来自本地存储，使用前逐项验证。 */
  const record: Record<string, unknown> = { ...value };
  /** 异常绑定不能被当成常规启动，避免损坏配置后打开错误的登录环境。 */
  if (
    record.accountId !== undefined &&
    record.accountId !== null &&
    (typeof record.accountId !== 'string' || !/^[0-9a-f-]{36}$/i.test(record.accountId))
  )
    return null;
  return {
    id: value.id,
    selected: record.selected !== false,
    title: typeof record.title === 'string' ? record.title.slice(0, 100) : '',
    accountId:
      typeof record.accountId === 'string' && /^[0-9a-f-]{36}$/i.test(record.accountId)
        ? record.accountId
        : undefined,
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

/** 恢复已有配置。正常首次无记录时预置双窗；异常丢失守卫激活、已清空列表和损坏配置保持为空。
 * @returns 用户目录及窗口配置。
 */
export function loadWindowConfig(): Saved {
  try {
    /** saved 只有明确缺失且未命中异常丢失守卫时才代表首次使用，空数组表示用户已清空窗口。 */
    const saved = readClientSetting(storageKey);
    if (saved === null)
      return {
        root: '',
        profiles: isConfigLossGuardActive()
          ? []
          : Array.from({ length: 2 }, () => createWindowProfile()),
      };
    /** raw 为尚未验证的持久化数据。 */
    const raw: unknown = JSON.parse(saved);
    if (typeof raw !== 'object' || raw === null || !('root' in raw) || !('profiles' in raw))
      return { root: '', profiles: [] };
    if (typeof raw.root !== 'string' || !Array.isArray(raw.profiles))
      return { root: '', profiles: [] };
    /** profiles 只保留通过校验的窗口配置。 */
    const profiles = raw.profiles
      .map((item: unknown) => parseProfile(item))
      .filter((item): item is WindowProfile => item !== null)
      .slice(0, 50);
    return { root: raw.root, profiles };
  } catch {
    return { root: '', profiles: [] };
  }
}
