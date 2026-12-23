/** @file 验证 @zaiji/ui 通用右键菜单组件的键盘导航、分隔线、禁用项与外部点击关闭。 */
import type { ComponentProps } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ContextMenu } from '@zaiji/ui';

type ContextMenuItems = ComponentProps<typeof ContextMenu>['items'];

describe('通用右键菜单组件', () => {
  it('支持键盘上下导航、Enter 触发选中、分隔线展示与 Escape 关闭', () => {
    /** onClose 记录关闭请求，onWorkbench 与 onQuit 记录具体动作回调。 */
    const onClose = vi.fn();
    const onWorkbench = vi.fn();
    const onQuit = vi.fn();
    const items: ContextMenuItems = [
      { id: 'workbench', label: '打开工作台', onSelect: onWorkbench },
      { id: 'disabled', label: '暂不可用', disabled: true, onSelect: vi.fn() },
      { id: 'sep', type: 'divider' },
      { id: 'quit', label: '退出崽记', danger: true, onSelect: onQuit },
    ];
    render(
      <div className="menu-host">
        <ContextMenu
          open
          anchorPoint={{ x: 40, y: 40 }}
          ariaLabel="测试菜单"
          items={items}
          onClose={onClose}
        />
      </div>,
    );
    const menu = screen.getByRole('menu', { name: '测试菜单' });
    expect(screen.getByRole('separator')).toBeTruthy();
    expect((screen.getByRole('menuitem', { name: '暂不可用' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    fireEvent.keyDown(menu, { key: 'Enter' });
    expect(onQuit).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('点击外部区域或点击菜单项触发对应回调并关闭', () => {
    const onClose = vi.fn();
    const onSelect = vi.fn();
    render(
      <div>
        <button type="button">外部区域</button>
        <ContextMenu
          open
          anchorPoint={{ x: 10, y: 10 }}
          ariaLabel="主菜单"
          items={[{ id: 'a', label: '操作项', onSelect }]}
          onClose={onClose}
        />
      </div>,
    );
    fireEvent.mouseDown(screen.getByRole('button', { name: '外部区域' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('menuitem', { name: '操作项' }));
    expect(onSelect).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
