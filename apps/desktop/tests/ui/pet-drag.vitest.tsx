/** @file 验证角色轻点、桌面拖拽阈值、原生释放等待与错误恢复。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePetDrag } from '../../src/features/desktop-pet/hooks/usePetDrag';

/** invoke、clicked 与 failed 分别观察原生请求、轻点和错误。 */
const native = vi.hoisted(() => ({ invoke: vi.fn<(...args: unknown[]) => Promise<void>>() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));
const clicked = vi.fn();
const failed = vi.fn();

/** 组合真实手势 Hook，避免 WebGL 干扰指针行为。@returns 测试角色按钮。 */
function Harness() {
  /** drag 为本次测试使用的真实手势状态。 */
  const drag = usePetDrag(failed);
  return (
    <button
      type="button"
      {...drag.handlers}
      data-dragging={String(drag.dragging)}
      onClick={() => {
        if (drag.allowClick()) clicked();
      }}
    >
      角色
    </button>
  );
}

describe('角色本体桌面拖拽', () => {
  beforeEach(() => {
    vi.stubGlobal('PointerEvent', MouseEvent);
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    vi.clearAllMocks();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('轻微移动仍是点击，超过阈值后只调用一次原生拖动并暂停到释放', async () => {
    /** complete 模拟原生检测到左键松开。 */
    let complete: () => void = () => {};
    native.invoke.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    render(<Harness />);
    /** button 是可拖动的角色本体。 */
    const button = screen.getByRole('button', { name: '角色' });
    fireEvent.pointerDown(button, { button: 0, screenX: 100, screenY: 100 });
    fireEvent.pointerMove(button, { screenX: 102, screenY: 102 });
    fireEvent.click(button);
    expect(clicked).toHaveBeenCalledOnce();
    fireEvent.pointerMove(button, { screenX: 130, screenY: 120 });
    fireEvent.pointerMove(button, { screenX: 150, screenY: 150 });
    fireEvent.click(button);
    expect(native.invoke).toHaveBeenCalledExactlyOnceWith('drag_desktop_pet');
    expect(clicked).toHaveBeenCalledOnce();
    expect(button.dataset.dragging).toBe('true');
    complete();
    await waitFor(() => expect(button.dataset.dragging).toBe('false'));
  });

  it('拖动失败会恢复动作并反馈错误', async () => {
    native.invoke.mockRejectedValueOnce('窗口不可用');
    render(<Harness />);
    /** button 为角色本体，失败后应退出拖动状态。 */
    const button = screen.getByRole('button');
    fireEvent.pointerDown(button, { button: 0, screenX: 100, screenY: 100 });
    fireEvent.pointerMove(button, { screenX: 120, screenY: 100 });
    await waitFor(() => expect(failed).toHaveBeenCalledWith(expect.stringContaining('窗口不可用')));
    expect(button.dataset.dragging).toBe('false');
  });
});
