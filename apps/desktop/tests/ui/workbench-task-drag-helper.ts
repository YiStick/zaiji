/** @file 工作台任务列表 Pointer Events 拖拽测试辅助（注入行矩形并触发完整指针重排）。 */
import { fireEvent, screen, within } from '@testing-library/react';
import { expect } from 'vitest';

/** 单元格几何中心坐标。 */
export interface TaskRowCenter {
  readonly x: number;
  readonly y: number;
}

/** 读取当前渲染清单中的所有任务勾选框标签顺序。@returns 任务名称数组。 */
export function renderedTaskLabels(): string[] {
  const list = screen.getByRole('list');
  return within(list)
    .getAllByRole('checkbox')
    .map((item) => item.getAttribute('aria-label') ?? '');
}

/** 在指定任务列表中按任务编号查找对应行元素。
 * @param list 任务列表容器。
 * @param taskId 任务编号。
 * @returns 命中的任务列表项元素。
 */
export function queryTaskRow(list: HTMLElement, taskId: string): HTMLLIElement {
  const row = list.querySelector<HTMLLIElement>(`li.wb-task[data-task-id="${taskId}"]`);
  if (!row) throw new Error(`找不到任务行节点：${taskId}`);
  return row;
}

/** 在 window 捕获阶段拦截原生 HTML5 dragstart，模拟 WebView2 屏蔽原生拖放。
 * @returns 清理拦截监听的注销函数。
 */
export function installDragStartBlocker(): () => void {
  const blocker = (event: Event): void => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  window.addEventListener('dragstart', blocker, true);
  return () => window.removeEventListener('dragstart', blocker, true);
}

/** 为列表内所有任务项注入单列或多列网格几何矩形，供 Pointer Events 坐标命中与 FLIP 计算。
 * @param list 任务列表容器。
 * @param columns 网格列数，默认 1 列纵向排布。
 * @returns 任务编号到中心坐标的映射。
 */
export function stubTaskRowRects(list: HTMLElement, columns = 1): Map<string, TaskRowCenter> {
  const centers = new Map<string, TaskRowCenter>();
  const rows = Array.from(list.querySelectorAll<HTMLLIElement>('li.wb-task[data-task-id]'));
  rows.forEach((row, index) => {
    const col = index % columns;
    const rowIndex = Math.floor(index / columns);
    const left = col * 332;
    const top = rowIndex * 64;
    Object.defineProperty(row, 'getBoundingClientRect', {
      configurable: true,
      value: () =>
        ({
          left,
          right: left + 320,
          top,
          bottom: top + 56,
          width: 320,
          height: 56,
          x: left,
          y: top,
          toJSON: () => ({}),
        }) as DOMRect,
    });
    const id = row.dataset.taskId;
    if (id) centers.set(id, { x: left + 24, y: top + 28 });
  });
  return centers;
}

/** 在屏蔽原生 HTML5 dragstart 下通过真实 Pointer Events 拖拽任务抓手到目标行。
 * @param fromId 源任务编号。
 * @param toId 目标任务编号。
 * @returns 无返回值。
 */
export function pointerDragTaskTo(fromId: string, toId: string): void {
  const list = screen.getByRole('list');
  const centers = stubTaskRowRects(list);
  const source = list.querySelector<HTMLLIElement>(`li.wb-task[data-task-id="${fromId}"]`);
  const target = list.querySelector<HTMLLIElement>(`li.wb-task[data-task-id="${toId}"]`);
  const handle = source?.querySelector<HTMLElement>('.wb-task-handle');
  const start = centers.get(fromId);
  const end = centers.get(toId);
  if (!source || !target || !handle || !start || !end) {
    throw new Error(`找不到任务抓手或目标节点：${fromId} -> ${toId}`);
  }
  expect(source.hasAttribute('draggable')).toBe(false);
  expect(handle.style.touchAction).toBe('none');
  expect(handle.style.userSelect).toBe('none');

  fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: start.x, clientY: start.y });
  expect(source.getAttribute('data-dragging')).toBe('true');
  fireEvent.pointerMove(window, { button: 0, pointerId: 1, clientX: end.x, clientY: end.y });
  expect(target.getAttribute('data-drag-over')).toBe('true');
  fireEvent.pointerUp(window, { button: 0, pointerId: 1, clientX: end.x, clientY: end.y });
  expect(source.getAttribute('data-dragging')).toBeNull();
  expect(target.getAttribute('data-drag-over')).toBeNull();
}
