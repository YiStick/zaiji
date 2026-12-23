/** @file 验证关闭方式选择、重复关闭、原生命令失败和监听清理。 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClosePrompt } from '../../src/app/components/ClosePrompt';
import { waitForDialogClosed } from './ui-test-helpers';

/** native 模拟原生边界，closeRequested 触发真实的关闭选择组件。 */
const native = vi.hoisted(() => ({
  /** 模拟隐藏主窗口或完全退出的原生命令。 */
  invoke: vi.fn<() => Promise<void>>(),
  /** 模拟关闭事件订阅及订阅失败。 */
  listen: vi.fn(),
  /** 检查组件卸载是否解除事件订阅。 */
  stop: vi.fn(),
  /** 保存订阅回调，以模拟用户再次关闭主窗口。 */
  closeRequested: () => {},
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: native.listen }));

/** 挂载原生关闭流程并打开弹框。@returns 完成订阅后的任务。 */
async function openPrompt(): Promise<void> {
  render(<ClosePrompt />);
  await waitFor(() => expect(native.listen).toHaveBeenCalled());
  act(() => native.closeRequested());
}

describe('主窗口关闭方式', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    native.invoke.mockReset().mockResolvedValue(undefined);
    native.stop.mockReset();
    /** _event 为关闭事件名称；callback 为需要模拟触发的订阅回调。 */
    native.listen.mockReset().mockImplementation(async (_event: string, callback: () => void) => {
      native.closeRequested = callback;
      return native.stop;
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('网页预览不连接原生关闭事件', () => {
    vi.unstubAllGlobals();
    render(<ClosePrompt />);
    expect(native.listen).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('重复关闭仅显示一个弹框，可取消并重新选择', async () => {
    await openPrompt();
    act(() => native.closeRequested());
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(document.activeElement?.textContent).toBe('最小化到系统托盘');
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    await waitForDialogClosed();
    act(() => native.closeRequested());
    expect(await screen.findByRole('dialog')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitForDialogClosed();
    expect(native.invoke).not.toHaveBeenCalled();
  });

  it.each([
    ['最小化到系统托盘', 'minimize_to_tray'],
    ['完全退出', 'quit_pingan_pet'],
  ])('选择%s时调用对应命令，成功后收起弹框', async (label, command) => {
    await openPrompt();
    fireEvent.click(screen.getByRole('button', { name: label }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(native.invoke).toHaveBeenCalledExactlyOnceWith(command);
  });

  it('命令执行中阻止重复提交和 Escape，失败后允许重试', async () => {
    /** fail 暂存原生命令的失败回调，用来检查请求未完成时的操作锁。 */
    let fail: (reason: string) => void = () => {};
    native.invoke.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          fail = reject;
        }),
    );
    await openPrompt();
    fireEvent.click(screen.getByRole('button', { name: '最小化到系统托盘' }));
    fireEvent.click(screen.getByRole('button', { name: '完全退出' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeNull();
    expect(native.invoke).toHaveBeenCalledTimes(1);
    await act(async () => fail('托盘尚未就绪'));
    expect(screen.getByRole('alert').textContent).toContain('托盘尚未就绪');
    fireEvent.click(screen.getByRole('button', { name: '最小化到系统托盘' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(native.invoke).toHaveBeenCalledTimes(2);
  });

  it('组件卸载时解除订阅', async () => {
    /** view 保存当前组件挂载，确保原生事件随组件生命周期释放。 */
    const view = render(<ClosePrompt />);
    await act(async () => {});
    view.unmount();
    expect(native.stop).toHaveBeenCalledOnce();
  });

  it('订阅完成前卸载也会释放迟到的监听', async () => {
    /** finish 控制原生订阅返回的时间。 */
    let finish: (stop: () => void) => void = () => {};
    native.listen.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    /** view 为尚未完成订阅的组件挂载。 */
    const view = render(<ClosePrompt />);
    view.unmount();
    await act(async () => finish(native.stop));
    expect(native.stop).toHaveBeenCalledOnce();
  });

  it('监听失败显示错误并保留可用操作', async () => {
    native.listen.mockRejectedValueOnce('事件不可用');
    render(<ClosePrompt />);
    expect((await screen.findByRole('alert')).textContent).toContain('事件不可用');
    expect(screen.getByRole('button', { name: '完全退出' })).toBeTruthy();
  });

  it('勾选记住选择后保存偏好，下次关闭直接执行且不弹窗；执行失败仍展示错误', async () => {
    await openPrompt();
    fireEvent.click(screen.getByRole('checkbox', { name: '记住我的选择，下次不再询问' }));
    fireEvent.click(screen.getByRole('button', { name: '最小化到系统托盘' }));
    await waitForDialogClosed();
    expect(localStorage.getItem('zaiji-close-behavior-v1')).toBe('minimize');
    expect(native.invoke).toHaveBeenCalledExactlyOnceWith('minimize_to_tray');

    /** 下次收到关闭请求不再弹出弹框，直接最小化到托盘。 */
    act(() => native.closeRequested());
    await waitFor(() => expect(native.invoke).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('dialog')).toBeNull();

    /** 若直达命令失败，则重新打开弹框提示真实错误。 */
    native.invoke.mockRejectedValueOnce('托盘图标不可用');
    act(() => native.closeRequested());
    expect((await screen.findByRole('alert')).textContent).toContain('托盘图标不可用');
  });
});
