/** @file 按角色保存结界卡推荐偏好，兼容旧版字段并在存储异常时回退默认值。 */
import {
  DEFAULT_SYNTHESIS_PREFERENCES,
  parseSynthesisPreferences,
} from '../model/synthesis-preferences';
import type { SynthesisPreferences } from '../model/synthesis-preferences';

/** 与游戏分享码使用不同存储键，更新偏好无需重新导入。 */
const STORAGE_PREFIX = 'yys-helper.realm-card-synthesis.preferences.v1.';

/** 读取已保存的偏好。@param role 区服及角色编号。@returns 已验证的偏好或默认值。 */
export function loadSynthesisPreferences(role: string | null): SynthesisPreferences {
  if (!role) return DEFAULT_SYNTHESIS_PREFERENCES;
  try {
    /** raw 为本地存储的 JSON 文本，支持无缝迁移旧版 priority/recycleOther 字段。 */
    const raw = localStorage.getItem(STORAGE_PREFIX + role);
    if (!raw) return DEFAULT_SYNTHESIS_PREFERENCES;
    return parseSynthesisPreferences(JSON.parse(raw)) ?? DEFAULT_SYNTHESIS_PREFERENCES;
  } catch {
    /* 浏览器存储不可用或内容损坏时用默认值打开。 */
    return DEFAULT_SYNTHESIS_PREFERENCES;
  }
}

/** 保存当前角色的偏好。@param role 区服及角色编号。@param preferences 当前选项。@returns 无返回值，存储异常不影响当前页面。 */
export function saveSynthesisPreferences(
  role: string | null,
  preferences: SynthesisPreferences,
): void {
  if (!role) return;
  try {
    localStorage.setItem(STORAGE_PREFIX + role, JSON.stringify(preferences));
  } catch {
    /* 当前选择已应用，由页面状态继续保留。 */
  }
}
