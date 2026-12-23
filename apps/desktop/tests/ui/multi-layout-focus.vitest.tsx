/** @file 回归验证拖拽排列时选中窗口自动前置、点击窗口卡片联动前置高亮及放大编辑快捷前置切换。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MultiLaunchPage } from '../../src/features/multi-launch/MultiLaunchPage';
import { initializeLayout } from './multi-layout-fixture';

/** 桌面桥接模拟，隔绝真实游戏进程。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: (command: string, args?: unknown) =>
    command === 'list_multi_accounts' ? Promise.resolve([]) : bridge.invoke(command, args),
}));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }));

/** 返回交互画布中按绘制层级排列的窗口标识列表（末尾为最上层前置窗口）。 */
function orderedWindowIds(stage: HTMLElement): Array<string | null> {
  return Array.from(stage.querySelectorAll('button[data-tile-id]')).map((node) =>
    node.getAttribute('data-tile-id'),
  );
}

describe('多开排列预览拖拽前置与窗口卡片兜底选中', () => {
  beforeEach(() => {
    initializeLayout(bridge);
  });

  it('拖拽底层窗口时立即将其前置至最顶层，松手后保持前置并在窗口卡片联动高亮', async () => {
    vi.stubGlobal('PointerEvent', MouseEvent);
    try {
      render(<MultiLaunchPage />);
      const stage = await screen.findByRole('region', { name: '显示器窗口排列预览' });
      const initialIds = orderedWindowIds(stage);
      expect(initialIds).toHaveLength(2);
      const firstId = initialIds[0]!;
      const secondId = initialIds[1]!;

      const workArea = stage.querySelector('[data-monitor-work-area="true"]')!;
      vi.spyOn(workArea, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        top: 0,
        width: 384,
        height: 208.8,
        right: 384,
        bottom: 208.8,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });
      const firstTile = stage.querySelector(`button[data-tile-id="${firstId}"]`)!;
      Object.defineProperty(firstTile, 'setPointerCapture', { value: vi.fn() });

      fireEvent.pointerDown(firstTile, { clientX: 20, clientY: 20, pointerId: 1 });
      expect(orderedWindowIds(stage)).toEqual([secondId, firstId]);
      expect(firstTile.getAttribute('data-dragging')).toBe('true');
      expect(firstTile.getAttribute('data-active')).toBe('true');

      fireEvent.pointerMove(firstTile, { clientX: 80, clientY: 40, pointerId: 1 });
      fireEvent.pointerUp(firstTile, { clientX: 80, clientY: 40, pointerId: 1 });
      expect(orderedWindowIds(stage)).toEqual([secondId, firstId]);
      expect(firstTile.getAttribute('data-dragging')).toBeNull();
      expect(firstTile.getAttribute('data-active')).toBe('true');
      expect(document.querySelector('[data-selected-info="true"]')?.textContent).toContain(
        '阴阳师 01',
      );

      const card01 = screen.getByRole('article', { name: '阴阳师 01' });
      expect(card01.getAttribute('data-preview-focused')).toBe('true');
      expect(within(card01).queryByRole('button', { name: /预览.*前置/ })).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('点击窗口卡片体可兜底前置被覆盖窗口，取消勾选后自动清除前置', async () => {
    render(<MultiLaunchPage />);
    const stage = await screen.findByRole('region', { name: '显示器窗口排列预览' });
    const [firstId, secondId] = orderedWindowIds(stage);

    const card01 = screen.getByRole('article', { name: '阴阳师 01' });
    const card02 = screen.getByRole('article', { name: '阴阳师 02' });

    fireEvent.click(within(card01).getByText('阴阳师 01'));
    expect(orderedWindowIds(stage)).toEqual([secondId, firstId]);
    expect(card01.getAttribute('data-preview-focused')).toBe('true');

    fireEvent.click(within(card02).getByText('阴阳师 02'));
    expect(orderedWindowIds(stage)).toEqual([firstId, secondId]);
    expect(card02.getAttribute('data-preview-focused')).toBe('true');
    expect(card01.getAttribute('data-preview-focused')).toBeNull();

    fireEvent.click(within(card02).getByRole('checkbox', { name: '参与批量操作' }));
    await waitFor(() => expect(card02.getAttribute('data-preview-focused')).toBeNull());
  });

  it('放大编辑弹框提供快捷前置窗口切换条与右下角 ⤡ 缩放手柄', async () => {
    render(<MultiLaunchPage />);
    await screen.findByRole('region', { name: '显示器窗口排列预览' });

    fireEvent.click(screen.getByRole('button', { name: '放大编辑' }));
    const editor = screen.getByRole('dialog', { name: '放大编辑排列' });
    const picker = within(editor).getByRole('group', { name: '选择前置窗口' });
    const editorStage = within(editor).getByRole('region', { name: '显示器窗口排列预览' });
    const [firstId, secondId] = orderedWindowIds(editorStage);
    expect(editorStage.querySelectorAll('[data-mon-resize]')).toHaveLength(2);

    fireEvent.click(within(picker).getByRole('button', { name: '阴阳师 01' }));
    expect(orderedWindowIds(editorStage)).toEqual([secondId, firstId]);
  });
});
