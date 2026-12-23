// @vitest-environment jsdom
/** @file 验证共享 HelpTooltip 的悬停、聚焦、点击、Esc 拦截、弹框顶层 Portal 与复选框隔离。 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Dialog, HelpTooltip } from '@zaiji/ui';
import { SettingOptionLabel } from '../../src/features/multi-launch/components/SettingOptionLabel';
import { settingHelpCopy } from '../../src/features/multi-launch/model/setting-help-copy';
import { waitForTooltipClosed } from './ui-test-helpers';

afterEach(() => {
  vi.useRealTimers();
});

describe('HelpTooltip 共享问号悬浮说明', () => {
  it('支持鼠标悬停、移入气泡防闪烁、键盘聚焦与点击切换', () => {
    vi.useFakeTimers();
    render(
      <div className="app-shell" data-theme="dream">
        <HelpTooltip label="查看测试说明" title="测试标题" lines={['第一段说明', '第二段说明']} />
      </div>,
    );
    /** trigger 是问号触发按钮。 */
    const trigger = screen.getByRole('button', { name: '查看测试说明' });
    expect(screen.queryByRole('tooltip')).toBeNull();

    fireEvent.mouseEnter(trigger);
    const tip = screen.getByRole('tooltip');
    expect(tip.textContent).toContain('测试标题');
    expect(tip.textContent).toContain('第一段说明');
    expect(trigger.getAttribute('aria-describedby')).toBe(tip.id);

    fireEvent.mouseLeave(trigger);
    fireEvent.mouseEnter(tip);
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(screen.getByRole('tooltip')).toBeTruthy();

    fireEvent.mouseLeave(tip);
    act(() => {
      vi.advanceTimersByTime(320);
    });
    expect(screen.queryByRole('tooltip')).toBeNull();

    fireEvent.focus(trigger);
    expect(screen.getByRole('tooltip')).toBeTruthy();
    fireEvent.blur(trigger);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(screen.queryByRole('tooltip')).toBeNull();

    fireEvent.click(trigger);
    expect(screen.getByRole('tooltip')).toBeTruthy();
    fireEvent.click(trigger);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('直接点击未聚焦问号按钮时不会因 focus 与 click 连续触发导致瞬间关闭', async () => {
    render(
      <div className="app-shell" data-theme="dream">
        <HelpTooltip label="查看点击聚焦说明" title="点击说明" lines={['点击后应保持展开']} />
      </div>,
    );
    const trigger = screen.getByRole('button', { name: '查看点击聚焦说明' });
    fireEvent.mouseDown(trigger);
    fireEvent.focus(trigger);
    fireEvent.click(trigger);
    expect(screen.getByRole('tooltip').textContent).toContain('点击后应保持展开');

    /** 再次点击已展开的按钮应正常收起；随后纯键盘聚焦仍可自动展开。 */
    fireEvent.mouseDown(trigger);
    fireEvent.click(trigger);
    await waitForTooltipClosed();

    fireEvent.blur(trigger);
    fireEvent.focus(trigger);
    expect(screen.getByRole('tooltip')).toBeTruthy();
  });

  it('在 Dialog 内按 Esc 优先关闭气泡而不关闭弹框', async () => {
    /** onClose 监测父级弹框是否被误关。 */
    const onClose = vi.fn();
    render(
      <div className="app-shell" data-theme="phoenix">
        <Dialog open title="测试弹框" onClose={onClose}>
          <HelpTooltip label="查看弹框内说明" title="弹框内标题" lines={['不会裁切']} />
        </Dialog>
      </div>,
    );
    expect(screen.getByRole('dialog', { name: '测试弹框' })).toBeTruthy();
    const trigger = screen.getByRole('button', { name: '查看弹框内说明' });

    fireEvent.click(trigger);
    expect(screen.getByRole('tooltip')).toBeTruthy();

    /** escapeEvent 模拟用户在气泡展开时首次按下 Esc。 */
    const escapeEvent = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      window.dispatchEvent(escapeEvent);
    });
    expect(escapeEvent.defaultPrevented).toBe(true);
    await waitForTooltipClosed();
    expect(onClose).not.toHaveBeenCalled();

    /** 气泡收起后再次按 Esc，才轮到父级 Dialog 响应关闭。 */
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('点击 SettingOptionLabel 中的问号按钮不会误切换相邻复选框', () => {
    /** onChange 记录复选框是否收到误触。 */
    const onChange = vi.fn();
    render(
      <div className="app-shell" data-theme="fox">
        <SettingOptionLabel
          text="高 DPI 清晰显示"
          checked
          onChange={onChange}
          help={settingHelpCopy.highDpi}
        />
      </div>,
    );
    const checkbox = screen.getByRole('checkbox', { name: '高 DPI 清晰显示' }) as HTMLInputElement;
    const trigger = screen.getByRole('button', { name: settingHelpCopy.highDpi.label });

    expect(checkbox.checked).toBe(true);
    fireEvent.click(trigger);
    expect(screen.getByRole('tooltip').textContent).toContain('1.56 倍 / 2.25 倍 / 4 倍');
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(checkbox);
    expect(onChange).toHaveBeenCalledWith(false);
  });
});
