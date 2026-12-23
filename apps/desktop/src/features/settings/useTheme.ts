/** @file 管理主题选择及本地持久化，支持跨窗口实时同步，存储不可用时仍允许本次会话切换。 */
import { useEffect, useState } from 'react';
import { resolveTheme, type ThemeId } from './theme-options';

/** storageKey 是本机主题偏好的存储键。 */
const storageKey = 'yys-helper.theme';

/**
 * 读取已保存的主题；存储不可用时使用默认主题。
 * @returns 安全解析后的主题编号。
 */
function readTheme(): ThemeId {
  try {
    return resolveTheme(localStorage.getItem(storageKey));
  } catch {
    return 'dream';
  }
}

/**
 * 创建主题状态，并在用户切换或跨窗口更新时同步。
 * @returns 当前主题和切换方法。
 */
export function useTheme() {
  /** theme 是当前显示主题，setTheme 更新当前会话的主题。 */
  const [theme, setTheme] = useState<ThemeId>(readTheme);

  useEffect(() => {
    /** 响应主窗口或其他独立小窗的主题切换，保持全局三主题一致。@param event 存储事件。@returns 无返回值。 */
    function handleStorage(event: StorageEvent): void {
      if (event.key !== storageKey && event.key !== null) return;
      setTheme(resolveTheme(event.newValue));
    }
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  /**
   * 立即应用主题并尽力保存偏好。
   * @param next 用户选择的主题编号。
   * @returns 无返回值。
   */
  function selectTheme(next: ThemeId): void {
    setTheme(next);
    try {
      localStorage.setItem(storageKey, next);
    } catch {
      /* 存储不可用时仍保留当前会话的选择。 */
    }
  }
  return { theme, selectTheme };
}
