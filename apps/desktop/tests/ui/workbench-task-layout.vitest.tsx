/** @file 验证工作台任务自由排版（列数持久化、Pointer Events 拖拽排序、筛选态重排、恢复默认）与手动记录诚实说明。 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkbenchTasks } from '../../src/features/workbench/components/WorkbenchTasks';
import type { TaskPeriod } from '../../src/features/workbench/model/types';
import {
  TASK_LAYOUT_STORAGE_KEY,
  readTaskLayout,
} from '../../src/features/workbench/services/task-layout-store';
import {
  installDragStartBlocker,
  pointerDragTaskTo,
  queryTaskRow,
  renderedTaskLabels,
  stubTaskRowRects,
} from './workbench-task-drag-helper';

/** 构造可复用的工作台清单组件默认属性。 */
function taskProps(
  period: TaskPeriod,
  checked: readonly string[] = [],
  onToggle: (id: string) => void = vi.fn(),
) {
  return { period, checked, disabled: false, recordReady: true, today: '2026-11-14', onToggle };
}

describe('工作台任务自由排版与手动记录口径', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it('默认 2 列展示且明确标注按角色手动勾选口径，切换列数实时持久化并跨周期共享', () => {
    const view = render(<WorkbenchTasks {...taskProps('daily')} />);
    expect(screen.getByText(/读取角色用于按角色隔离保存；每日清单需手动勾选/)).toBeTruthy();
    expect(screen.getByText('手动记录')).toBeTruthy();
    expect(screen.getByRole('list').getAttribute('data-columns')).toBe('2');

    const group = screen.getByRole('radiogroup', { name: '每日任务排版列数' });
    fireEvent.click(within(group).getByRole('radio', { name: '3列' }));
    expect(screen.getByRole('list').getAttribute('data-columns')).toBe('3');
    expect(readTaskLayout().columns).toBe('3');
    expect(localStorage.getItem(TASK_LAYOUT_STORAGE_KEY)).toContain('"columns":"3"');

    view.rerender(<WorkbenchTasks {...taskProps('weekly')} />);
    expect(screen.getByText(/每周清单需手动勾选/)).toBeTruthy();
    expect(screen.getByRole('list').getAttribute('data-columns')).toBe('3');

    fireEvent.click(screen.getByRole('radio', { name: '自动' }));
    expect(screen.getByRole('list').getAttribute('data-columns')).toBe('auto');
  });

  it('拦截原生 dragstart 下通过指针拖拽重排，不误触 Checkbox，保留隐藏项并支持一键恢复默认', () => {
    const unblock = installDragStartBlocker();
    const onToggle = vi.fn();
    try {
      const view = render(<WorkbenchTasks {...taskProps('daily', ['region'], onToggle)} />);
      expect(screen.queryByRole('button', { name: '恢复默认' })).toBeNull();
      expect(renderedTaskLabels().slice(0, 4)).toEqual([
        '结界寄养',
        '地域鬼王',
        '年兽与石距',
        '金币与经验妖怪',
      ]);

      pointerDragTaskTo('nian-kraken', 'foster');
      expect(onToggle).not.toHaveBeenCalled();
      expect(renderedTaskLabels().slice(0, 4)).toEqual([
        '年兽与石距',
        '结界寄养',
        '地域鬼王',
        '金币与经验妖怪',
      ]);
      expect(screen.getByRole('button', { name: '恢复默认' })).toBeTruthy();

      // 勾选操作保持零干扰，且筛选未完成下拖拽仍保留已完成项“地域鬼王”在完整序列中。
      fireEvent.click(screen.getByRole('checkbox', { name: '年兽与石距' }));
      expect(onToggle).toHaveBeenCalledWith('nian-kraken');

      fireEvent.click(screen.getByRole('checkbox', { name: '仅看未完成' }));
      expect(renderedTaskLabels()).not.toContain('地域鬼王');
      pointerDragTaskTo('monster', 'nian-kraken');
      expect(onToggle).toHaveBeenCalledTimes(1);
      fireEvent.click(screen.getByRole('checkbox', { name: '仅看未完成' }));
      expect(renderedTaskLabels().slice(0, 4)).toEqual([
        '金币与经验妖怪',
        '年兽与石距',
        '结界寄养',
        '地域鬼王',
      ]);

      // 切到每周任务仍保持独立默认顺序，不受每日拖拽影响。
      view.rerender(<WorkbenchTasks {...taskProps('weekly', [], onToggle)} />);
      expect(screen.queryByRole('button', { name: '恢复默认' })).toBeNull();
      expect(renderedTaskLabels()[0]).toBe('图鉴与副本分享');

      // 切回每日任务并一键恢复默认顺序。
      view.rerender(<WorkbenchTasks {...taskProps('daily', ['region'], onToggle)} />);
      fireEvent.click(screen.getByRole('button', { name: '恢复默认' }));
      expect(screen.queryByRole('button', { name: '恢复默认' })).toBeNull();
      expect(renderedTaskLabels().slice(0, 4)).toEqual([
        '结界寄养',
        '地域鬼王',
        '年兽与石距',
        '金币与经验妖怪',
      ]);
    } finally {
      unblock();
    }
  });

  it('拖拽期间渲染无 Checkbox 浮空镜像、兄弟项平滑 translate3d 让位，松手立即重排并标记落地反馈', () => {
    vi.useFakeTimers();
    const unblock = installDragStartBlocker();
    const onToggle = vi.fn();
    try {
      render(<WorkbenchTasks {...taskProps('daily', ['region'], onToggle)} />);
      const list = screen.getByRole('list');
      const centers = stubTaskRowRects(list, 2);
      const checkboxCountBefore = screen.getAllByRole('checkbox').length;
      const source = queryTaskRow(list, 'foster');
      const sibling = queryTaskRow(list, 'region');
      const target = queryTaskRow(list, 'nian-kraken');
      const handle = source.querySelector<HTMLElement>('.wb-task-handle')!;
      const start = centers.get('foster')!;
      const end = centers.get('nian-kraken')!;

      fireEvent.pointerDown(handle, {
        button: 0,
        pointerId: 7,
        clientX: start.x,
        clientY: start.y,
      });
      expect(source.getAttribute('data-dragging')).toBe('true');

      const ghost = document.body.querySelector<HTMLElement>('.wb-task-ghost');
      expect(ghost).not.toBeNull();
      expect(ghost?.textContent).toContain('结界寄养');
      expect(ghost?.querySelector('input, .wb-task, [data-task-id], [data-sort-id]')).toBeNull();
      expect(screen.getAllByRole('checkbox')).toHaveLength(checkboxCountBefore);

      fireEvent.pointerMove(window, { button: 0, pointerId: 7, clientX: end.x, clientY: end.y });
      expect(sibling.style.transform).toContain('translate3d(');
      expect(target.style.transform).toContain('translate3d(');

      fireEvent.pointerUp(window, { button: 0, pointerId: 7, clientX: end.x, clientY: end.y });
      expect(onToggle).not.toHaveBeenCalled();
      expect(renderedTaskLabels().slice(0, 3)).toEqual(['地域鬼王', '年兽与石距', '结界寄养']);
      expect(source.getAttribute('data-dragging')).toBeNull();
      expect(source.getAttribute('data-drag-settled')).toBe('true');
      expect(sibling.style.transform).toBe('');

      act(() => vi.advanceTimersByTime(450));
      expect(document.body.querySelector('.wb-task-ghost')).toBeNull();
      expect(source.getAttribute('data-drag-settled')).toBeNull();
    } finally {
      unblock();
    }
  });
});
