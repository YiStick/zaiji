/** @file 验证 @zaiji/ui ChoiceMenu（单/多选）、SegmentedControl 与 ContextMenu 键盘及边界交互。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ChoiceMenu, ContextMenu, SegmentedControl } from '@zaiji/ui';
import { getChoiceTrigger } from './ui-test-helpers';

describe('共享菜单与分段控件键盘和边界交互', () => {
  it('ChoiceMenu 多选模式支持空选项、单选/多选摘要、键盘切换、外部点击与 Tab/Escape 关闭', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <ChoiceMenu
        multiple
        options={[]}
        values={[]}
        ariaLabel="选择窗口"
        placeholder="请选择窗口"
        emptyText="暂无窗口"
        onValuesChange={onChange}
      />,
    );
    const trigger = getChoiceTrigger('选择窗口');
    expect(trigger.disabled).toBe(true);
    expect(trigger.textContent).toContain('暂无窗口');

    const options = [
      { value: 'w1', label: '窗口一' },
      { value: 'w2', label: '窗口二' },
    ];
    rerender(
      <ChoiceMenu
        multiple
        options={options}
        values={['w1']}
        ariaLabel="选择窗口"
        placeholder="请选择窗口"
        emptyText="暂无窗口"
        summaryFormatter={(selected) =>
          selected.length === 1 ? selected[0].label : `已选 ${selected.length} 个窗口`
        }
        onValuesChange={onChange}
      />,
    );
    expect(trigger.textContent).toContain('窗口一');

    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(screen.getByRole('listbox', { name: '选择窗口' })).toBeTruthy();
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith(['w1', 'w2']);
    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(screen.queryByRole('listbox', { name: '选择窗口' })).toBeNull();

    fireEvent.click(trigger);
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('listbox', { name: '选择窗口' })).toBeNull();

    rerender(
      <ChoiceMenu
        multiple
        options={options}
        values={['w1', 'w2']}
        ariaLabel="选择窗口"
        placeholder="请选择窗口"
        emptyText="暂无窗口"
        summaryFormatter={(selected) =>
          selected.length === 1 ? selected[0].label : `已选 ${selected.length} 个窗口`
        }
        onValuesChange={onChange}
      />,
    );
    expect(trigger.textContent).toContain('已选 2 个窗口');
    fireEvent.keyDown(trigger, { key: 'ArrowUp' });
    fireEvent.keyDown(trigger, { key: 'Tab' });
    expect(screen.queryByRole('listbox', { name: '选择窗口' })).toBeNull();
  });

  it('ChoiceMenu 单选模式支持键盘 Home/End/Enter/Escape/Tab、悬停高亮与外部关闭', () => {
    const onChange = vi.fn();
    render(
      <ChoiceMenu
        ariaLabel="选择方向"
        value="a"
        onChange={onChange}
        options={[
          { value: 'a', label: '破势', leading: <img src="/a.png" alt="" /> },
          { value: 'b', label: '海月', leading: <img src="/b.png" alt="" /> },
          { value: 'c', label: '狂骨' },
        ]}
      />,
    );
    const trigger = getChoiceTrigger('选择方向');
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    fireEvent.keyDown(trigger, { key: 'End' });
    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('c');

    fireEvent.click(trigger);
    const optB = screen.getByRole('option', { name: /海月/ });
    fireEvent.mouseEnter(optB);
    fireEvent.mouseDown(optB);
    fireEvent.keyDown(trigger, { key: 'Home' });
    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(screen.queryByRole('listbox', { name: '选择方向' })).toBeNull();

    fireEvent.click(trigger);
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('listbox', { name: '选择方向' })).toBeNull();
  });

  it('SegmentedControl 与 ContextMenu 覆盖左/上/End 键与菜单键盘触发/Escape 关闭', () => {
    const onSegChange = vi.fn();
    render(
      <SegmentedControl
        value="b"
        ariaLabel="模式"
        size="default"
        onChange={onSegChange}
        options={[
          { value: 'a', label: '甲' },
          { value: 'b', label: '乙' },
          { value: 'c', label: '丙' },
        ]}
      />,
    );
    const radioB = screen.getByRole('radio', { name: '乙' });
    fireEvent.keyDown(radioB, { key: 'ArrowLeft' });
    expect(onSegChange).toHaveBeenCalledWith('a');
    fireEvent.keyDown(radioB, { key: 'End' });
    expect(onSegChange).toHaveBeenLastCalledWith('c');

    const onClose = vi.fn();
    const onSecond = vi.fn();
    render(
      <ContextMenu
        open
        anchorPoint={{ x: 20, y: 20 }}
        ariaLabel="主菜单"
        onClose={onClose}
        items={[
          { id: 'one', label: '第一项', onSelect: vi.fn() },
          { id: 'two', label: '第二项', onSelect: onSecond },
        ]}
      />,
    );
    const menu = screen.getByRole('menu', { name: '主菜单' });
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    fireEvent.keyDown(menu, { key: 'Enter' });
    expect(onSecond).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
