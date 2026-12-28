/** @file 桌面端全局快捷键绑定：支持 Ctrl+B 折叠侧栏、Ctrl+, 设置、Ctrl+K 聚焦当前可见检索与 Ctrl+R 单读（禁整页刷新且隔离栈顶模态弹框）。 */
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

const SEARCH_INPUT_SELECTOR =
  'input[type="search"], input[placeholder*="搜索"], input[placeholder*="筛选"]';

/** 判断事件目标或焦点节点是否位于可编辑表单元素内（遵循最近一层 contenteditable 边界）。 */
function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  const ce = target.closest('[contenteditable]');
  return ce !== null && ce.getAttribute('contenteditable')?.toLowerCase() !== 'false';
}

/** 判断节点在当前文档树中是否真实可见（排除 hidden/aria-hidden/inert、隐藏样式及闭合 details 非首 summary 子树）。 */
function isVisibleElement(node: HTMLElement): boolean {
  if (node.hidden || node.closest('[hidden], [aria-hidden="true"], [inert]') !== null) return false;
  let current: HTMLElement | null = node;
  while (current && current !== document.body) {
    const style = window.getComputedStyle(current);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    const parent: HTMLElement | null = current.parentElement;
    if (parent instanceof HTMLDetailsElement && !parent.open) {
      const firstSummary = Array.from(parent.children).find((c) => c.tagName === 'SUMMARY');
      if (current !== firstSummary) return false;
    }
    current = parent;
  }
  return true;
}

/** 读取当前 LIFO 栈顶可见模态容器，与 Portal 挂载顺序及 useModalFocusTrap 严格对齐。 */
function resolveTopActiveModal(): HTMLElement | null {
  const modals = Array.from(
    document.querySelectorAll<HTMLElement>('[aria-modal="true"]:not([data-state="exiting"])'),
  ).filter(isVisibleElement);
  return modals.length > 0 ? modals[modals.length - 1] : null;
}

/** 注册客户端窗口全局键盘快捷指令；存在活跃模态框时严禁穿透栈顶焦点锁或销毁背景页面。 */
export function useGlobalShortcuts({
  onToggleSidebar,
  onOpenSettings,
  onRereadRole,
}: GlobalShortcutsOptions): void {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      const activeModal = resolveTopActiveModal();

      if (key === 'r') {
        // 始终拦截 WebView2 原生整页硬刷新；仅在无模态框、非编辑区且无 Shift 时触发角色单读。
        event.preventDefault();
        const editable =
          isEditableElement(event.target) || isEditableElement(document.activeElement);
        if (!activeModal && !event.shiftKey && !editable) {
          onRereadRole();
        }
        return;
      }
      if (key === 'k' && !event.shiftKey) {
        const scope: ParentNode | null = activeModal ?? document.querySelector('main');
        const candidates = scope
          ? scope.querySelectorAll<HTMLInputElement>(SEARCH_INPUT_SELECTOR)
          : [];
        const searchInput = Array.from(candidates).find(
          (el) => !el.disabled && isVisibleElement(el),
        );
        if (searchInput) {
          event.preventDefault();
          searchInput.focus();
          searchInput.select();
        }
        return;
      }
      if (activeModal) return;
      if (key === 'b' && !event.shiftKey) {
        event.preventDefault();
        onToggleSidebar();
        return;
      }
      if (event.key === ',') {
        event.preventDefault();
        onOpenSettings();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onOpenSettings, onRereadRole, onToggleSidebar]);
}
