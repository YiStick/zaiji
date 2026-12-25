/** @file 对齐 @zaiji/ui 现代 ARIA 与交互契约的桌面端 UI 测试公共辅助函数。 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';

/** 可访问性名称匹配器类型。 */
export type AccessibleNameMatcher = string | RegExp;

/** ChoiceMenu 触发器元素类型（兼容普通按钮与顶框可搜索组合框壳层）。 */
export type ChoiceTriggerElement = HTMLElement & { readonly disabled?: boolean };

/**
 * 在指定容器或全局文档中查找 @zaiji/ui ChoiceMenu 触发器（普通 button 或可搜索 combobox 壳层）。
 * @param name 控件的可访问性名称（对应 ariaLabel / aria-label / 关联 label）。
 * @param container 可选限定查询容器。
 * @returns 匹配的触发器元素。
 */
export function getChoiceTrigger(
  name: AccessibleNameMatcher,
  container?: HTMLElement,
): ChoiceTriggerElement {
  const queries = container ? within(container) : screen;
  const buttonMatches = queries
    .queryAllByRole('button', { name })
    .filter((node): node is HTMLButtonElement => node.getAttribute('aria-haspopup') === 'listbox');
  if (buttonMatches.length === 1) {
    return buttonMatches[0];
  }
  const comboboxMatches = queries
    .queryAllByRole('combobox', { name })
    .filter((node) => node.getAttribute('aria-haspopup') === 'listbox');
  if (comboboxMatches.length === 1) {
    return (
      (comboboxMatches[0].closest('.z-choice-trigger') as ChoiceTriggerElement | null) ??
      comboboxMatches[0]
    );
  }
  const total = buttonMatches.length + comboboxMatches.length;
  if (total > 1) {
    throw new Error(`找到 ${total} 个匹配「${String(name)}」的 ChoiceMenu 触发器`);
  }
  const labeled = queries.getByLabelText(name);
  if (labeled.getAttribute('aria-haspopup') === 'listbox') {
    return (
      (labeled.closest('.z-choice-trigger') as ChoiceTriggerElement | null) ??
      (labeled as ChoiceTriggerElement)
    );
  }
  throw new Error(`未找到匹配「${String(name)}」的 ChoiceMenu 触发器`);
}

/**
 * 展开指定 ChoiceMenu 并返回其 Portal 渲染的 listbox 容器。
 * @param triggerOrName 触发器元素或可访问性名称。
 * @param container 可选限定查询容器。
 * @returns 展开后的 role="listbox" 元素。
 */
export function openChoiceMenu(
  triggerOrName: HTMLElement | AccessibleNameMatcher,
  container?: HTMLElement,
): HTMLElement {
  const trigger =
    typeof triggerOrName === 'string' || triggerOrName instanceof RegExp
      ? getChoiceTrigger(triggerOrName, container)
      : triggerOrName;
  const expanded =
    trigger.getAttribute('aria-expanded') ??
    trigger.querySelector('[role="combobox"]')?.getAttribute('aria-expanded');
  if (expanded !== 'true') {
    fireEvent.click(trigger);
  }
  return screen.getByRole('listbox');
}

/**
 * 展开 ChoiceMenu 并点击匹配指定文案的候选项。
 * @param triggerOrName 触发按钮元素或可访问性名称。
 * @param optionName 候选项可见文本或正则。
 * @param container 可选限定查询容器。
 */
export function selectChoiceOption(
  triggerOrName: HTMLElement | AccessibleNameMatcher,
  optionName: AccessibleNameMatcher,
  container?: HTMLElement,
): void {
  const listbox = openChoiceMenu(triggerOrName, container);
  fireEvent.click(within(listbox).getByRole('option', { name: optionName }));
}

/**
 * 向 @zaiji/ui NumberInput 写入草稿并通过 blur 提交受控数值。
 * @param input 目标输入框元素。
 * @param value 待提交的数值或文本（空字符串表示清空为 null）。
 */
export function commitNumberInput(input: HTMLElement, value: string | number): void {
  fireEvent.change(input, { target: { value: String(value) } });
  fireEvent.blur(input);
}

/**
 * 在分页器中切换每页显示条数（对齐 @zaiji/ui ListPagination 的 ChoiceMenu）。
 * @param size 目标每页条数。
 * @param container 可选限定查询容器。
 */
export function selectPaginationSize(size: number, container?: HTMLElement): void {
  selectChoiceOption('每页显示条数', `${size} 项`, container);
}

/**
 * 等待基于 usePresence 的 Dialog 或 ConfirmDialog 完成退场卸载。
 * @param role 弹框角色，默认 'dialog'，确认框传 'alertdialog'。
 * @param name 可选弹框标题匹配器。
 */
export async function waitForDialogClosed(
  role: 'dialog' | 'alertdialog' = 'dialog',
  name?: AccessibleNameMatcher,
): Promise<void> {
  await waitFor(() => {
    const found = screen.queryByRole(role, name ? { name } : undefined);
    if (found !== null) {
      throw new Error(`弹框 ${role} 尚未完成退场卸载`);
    }
  });
}

/**
 * 等待基于 usePresence 的 Popover Tooltip 完成退场卸载。
 * @param name 可选 tooltip 名称匹配器。
 */
export async function waitForTooltipClosed(name?: AccessibleNameMatcher): Promise<void> {
  await waitFor(() => {
    const found = screen.queryByRole('tooltip', name ? { name } : undefined);
    if (found !== null) {
      throw new Error('悬浮提示尚未完成退场卸载');
    }
  });
}
