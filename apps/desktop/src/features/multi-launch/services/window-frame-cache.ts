/** @file 保存窗口装饰的本机测量缓存；不记录账号、标题、坐标或运行状态。 */
import { readClientSetting, writeClientSetting } from '../../../shared/preferences/client-settings';
import { windowFrameLimits, type WindowFrame } from '../model/window-frames';

/** 装饰记录与窗口配置分开存储，旧版配置无需迁移。 */
const storageKey = 'pinganchong-window-frames-v1';

/** 校验可持久化的物理像素装饰。
 * @param value 本机存储的未知条目。
 * @returns 是否为允许使用的装饰记录。
 */
function isWindowFrame(value: unknown): value is WindowFrame {
  if (typeof value !== 'object' || value === null) return false;
  /** item 的字段逐个检查，通过前仍保留 unknown 类型。 */
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === 'string' &&
    item.id.length > 0 &&
    typeof item.monitorId === 'string' &&
    Number(item.borderLeft) + Number(item.borderRight) <= Number(item.extraWidth) &&
    Number(item.borderTop) + Number(item.borderBottom) <= Number(item.extraHeight) &&
    ['extraWidth', 'extraHeight', 'borderLeft', 'borderRight', 'borderTop', 'borderBottom'].every(
      (key) => {
        /** limit 限制装饰总尺寸和可共享细边框，防止损坏数据影响排列。 */
        const limit = key.startsWith('extra')
          ? windowFrameLimits.decoration
          : windowFrameLimits.border;
        return Number.isInteger(item[key]) && Number(item[key]) >= 0 && Number(item[key]) <= limit;
      },
    )
  );
}

/** 恢复最近测量；损坏或禁止存储时回退到本轮首次测量。
 * @returns 最多五十条有效装饰记录。
 */
export function loadWindowFrames(): WindowFrame[] {
  try {
    /** value 是未信任的本机 JSON，只恢复逐条通过验证的装饰。 */
    const value: unknown = JSON.parse(readClientSetting(storageKey) ?? '[]');
    return Array.isArray(value)
      ? value.filter(isWindowFrame).slice(-windowFrameLimits.records)
      : [];
  } catch {
    return [];
  }
}

/** 保存测量缓存；存储不可用不影响实时窗口操作。
 * @param frames 已经校验的装饰记录。
 * @returns 无返回值。
 */
export function saveWindowFrames(frames: WindowFrame[]): void {
  try {
    /** serialized 与本机已保存内容相同时不重复触发同步写入。 */
    const serialized = JSON.stringify(frames);
    if (readClientSetting(storageKey) !== serialized) writeClientSetting(storageKey, serialized);
  } catch {
    /* 当前会话继续使用 Hook 内的有效装饰数据。 */
  }
}
