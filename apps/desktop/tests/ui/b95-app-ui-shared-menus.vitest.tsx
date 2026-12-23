/** @file 覆盖共享分段控件、右键菜单、单选/多选下拉菜单与技能悬浮列表的键盘/鼠标边界分支。 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SkillList, SkillTooltip } from '@zaiji/game-assets';
import { ChoiceMenu, ContextMenu, SegmentedControl } from '@zaiji/ui';
import { getChoiceTrigger } from './ui-test-helpers';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('共享菜单、分段器与技能提示边界分支', () => {
  it('SegmentedControl 覆盖修饰键、非法键、全禁用回退、已选中再点不重复回调及 Home/End', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <SegmentedControl
        ariaLabel="策略"
        value="a"
        onChange={onChange}
        options={[
          { value: 'a', label: '甲' },
          { value: 'b', label: '乙', disabled: true },
          { value: 'c', label: '丙' },
        ]}
      />,
    );
    const radioA = screen.getByRole('radio', { name: '甲' });
    fireEvent.click(radioA);
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.keyDown(radioA, { key: 'ArrowRight', ctrlKey: true });
    fireEvent.keyDown(radioA, { key: 'Tab' });
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.keyDown(radioA, { key: 'ArrowRight' });
    expect(onChange).toHaveBeenCalledWith('c');
    fireEvent.keyDown(radioA, { key: 'Home' });
    fireEvent.keyDown(radioA, { key: 'End' });

    /** 全禁用分支：Home/End/方向键安全返回不抛错。 */
    rerender(
      <SegmentedControl
        ariaLabel="策略"
        value="a"
        onChange={onChange}
        options={[
          { value: 'a', label: '甲', disabled: true },
          { value: 'b', label: '乙', disabled: true },
        ]}
      />,
    );
    fireEvent.keyDown(screen.getByRole('radio', { name: '甲' }), { key: 'ArrowRight' });
    fireEvent.keyDown(screen.getByRole('radio', { name: '甲' }), { key: 'Home' });
  });

  it('ContextMenu 覆盖外部点击关闭与键盘上下导航循环', () => {
    const onClose = vi.fn();
    const onPick = vi.fn();
    render(
      <div>
        <button type="button">外部区域</button>
        <ContextMenu
          open
          anchorPoint={{ x: 100, y: 100 }}
          ariaLabel="右键菜单"
          onClose={onClose}
          items={[
            { id: '1', label: '项一', onSelect: onPick },
            { id: '2', label: '项二', onSelect: onPick },
          ]}
        />
      </div>,
    );
    const menu = screen.getByRole('menu', { name: '右键菜单' });
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    fireEvent.mouseDown(screen.getByRole('button', { name: '外部区域' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('ChoiceMenu 单选与多选覆盖 Tab/Home/End/Enter 键盘交互、清空与鼠标悬停', () => {
    const onChoice = vi.fn();
    render(
      <ChoiceMenu
        ariaLabel="单选菜单"
        value="a"
        onChange={onChoice}
        options={[
          { value: 'a', label: '选项A' },
          { value: 'b', label: '选项B' },
        ]}
      />,
    );
    const trigger = getChoiceTrigger('单选菜单');
    fireEvent.click(trigger);
    fireEvent.keyDown(trigger, { key: 'End' });
    fireEvent.keyDown(trigger, { key: 'Home' });
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(onChoice).toHaveBeenCalledWith('b');

    fireEvent.click(trigger);
    fireEvent.keyDown(trigger, { key: 'Tab' });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    const onMulti = vi.fn();
    render(
      <ChoiceMenu
        multiple
        showBatchActions
        ariaLabel="多选菜单"
        values={['x']}
        onValuesChange={onMulti}
        placeholder="请选择"
        emptyText="暂无可选项"
        options={[
          { value: 'x', label: '甲项' },
          { value: 'y', label: '乙项' },
        ]}
      />,
    );
    const multiTrigger = getChoiceTrigger('多选菜单');
    fireEvent.click(multiTrigger);
    const optY = screen.getByRole('option', { name: '乙项' });
    fireEvent.mouseEnter(optY);
    fireEvent.mouseDown(optY);
    fireEvent.keyDown(multiTrigger, { key: ' ' });
    expect(onMulti).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '清空' }));
    expect(onMulti).toHaveBeenCalledWith([]);
    fireEvent.mouseDown(document.body);
  });

  it('SkillList 与 SkillTooltip 覆盖鼠标移入/移出延时关闭、Escape 关闭与联结/无等级/未知等级态', () => {
    vi.useFakeTimers();
    const detail = {
      name: '普攻',
      type: '技能',
      icon: '/a.png',
      iconNote: '角标备注',
      levels: [],
    };
    const { container } = render(
      <>
        <SkillList
          skills={[
            { id: '1', name: '普攻', level: 1, noLevel: true, detail },
            { id: '2', name: '联结技', level: null, link: true },
            { id: '3', name: '未知技', level: null },
          ]}
        />
        <SkillTooltip skill={{ id: '1', name: '普攻', level: null, noLevel: true, detail }} />
      </>,
    );
    const btn = screen.getByRole('button', { name: /普攻，无法升级/ });
    fireEvent.mouseEnter(btn);
    expect(screen.getByRole('tooltip').textContent).toContain('无法升级');
    fireEvent.mouseLeave(btn);
    const tooltipEl = document.body.querySelector('.skill-tooltip');
    if (tooltipEl) {
      fireEvent.mouseEnter(tooltipEl);
      fireEvent.mouseLeave(tooltipEl);
    }
    act(() => {
      vi.advanceTimersByTime(320);
    });
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(container.textContent).toContain('无法升级');
  });
});
