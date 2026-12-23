/** @file 桌面端全局快捷键绑定：支持 Ctrl+B 折叠侧栏、Ctrl+, 设置、Ctrl+K 聚焦检索与 Ctrl+R 单读。 */
import { useEffect } from 'react';

/** 全局快捷键动作回调集合。 */
export interface GlobalShortcutsOptions {
  /** 切换侧边导航折叠状态（Ctrl+B）。 */
  readonly onToggleSidebar: () => void;
  /** 跳转设置中心（Ctrl+,）。 */
  readonly onOpenSettings: () => void;
  /** 原地更新当前角色数据（Ctrl+R）。 */
  readonly onRereadRole: () => void;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

/** 注册客户端窗口全局键盘快捷指令。 */
export function useGlobalShortcuts({
  onToggleSidebar,
  onOpenSettings,
  onRereadRole,
}: GlobalShortcutsOptions): void {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const key = event.key.toLowerCase();

      if (key === 'b' && !event.shiftKey) {
        event.preventDefault();
        onToggleSidebar();
        return;
      }
      if (event.key === ',') {
        event.preventDefault();
        onOpenSettings();
        return;
      }
      if (key === 'k' && !event.shiftKey) {
        const searchInput = document.querySelector<HTMLInputElement>(
          'main input[type="search"], main input[placeholder*="搜索"], main input[placeholder*="筛选"]',
        );
        if (searchInput) {
          event.preventDefault();
          searchInput.focus();
          searchInput.select();
        }
        return;
      }
      if (key === 'r' && !event.shiftKey && !isEditableElement(event.target)) {
        event.preventDefault();
        onRereadRole();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onOpenSettings, onRereadRole, onToggleSidebar]);
}
