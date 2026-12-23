/** @file 区分轻点与拖拽，原生移动桌宠窗口，网页预览移动整个角色容器。 */
import { invoke } from '@tauri-apps/api/core';
import { useRef, useState, type PointerEvent } from 'react';
import { isPetDesktop } from '../services/pet-bridge';

/** 一次按下的起点和预览偏移，屏幕坐标避免窗口移动后抖动。 */
interface DragOrigin {
  /** 按下时的屏幕横坐标。 */
  x: number;
  /** 按下时的屏幕纵坐标。 */
  y: number;
  /** 本次按下前的预览横向偏移。 */
  offsetX: number;
  /** 本次按下前的预览纵向偏移。 */
  offsetY: number;
}

/**
 * 提供角色本体及顶部羽纹共用的拖拽事件。
 * @param reportError 原生窗口移动失败的反馈。
 * @returns 手势事件、暂停状态和网页预览偏移。
 */
export function usePetDrag(reportError: (reason: string) => void) {
  /** origin、moved 与 pending 分别管理按下起点、点击抑制和原生操作锁。 */
  const origin = useRef<DragOrigin | undefined>(undefined);
  const moved = useRef(false);
  const pending = useRef(false);
  /** dragging 用于暂停动作，offset 仅供网页内预览定位。 */
  const [dragging, setDragging] = useState(false);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  /** 记录左键位置，保持轻点可触发回应。@param event 指针事件。@returns 无返回值。 */
  function onPointerDown(event: PointerEvent<HTMLButtonElement>): void {
    if (event.button !== 0 || pending.current) return;
    moved.current = false;
    origin.current = { x: event.screenX, y: event.screenY, offsetX: offset.x, offsetY: offset.y };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  /** 超过阈值后拖动整个窗口。@param event 指针移动事件。@returns 无返回值。 */
  function onPointerMove(event: PointerEvent<HTMLButtonElement>): void {
    /** start、dx、dy 为按下记录及本次屏幕坐标差。 */
    const start = origin.current;
    if (!start || pending.current) return;
    const dx = event.screenX - start.x;
    const dy = event.screenY - start.y;
    if (!moved.current && Math.hypot(dx, dy) < 5) return;
    moved.current = true;
    setDragging(true);
    if (!isPetDesktop()) {
      setOffset({ x: start.offsetX + dx, y: start.offsetY + dy });
      return;
    }
    pending.current = true;
    origin.current = undefined;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    void invoke('drag_desktop_pet')
      .catch((reason) => {
        reportError(`拖拽失败：${String(reason)}`);
      })
      .finally(() => {
        pending.current = false;
        setDragging(false);
      });
  }

  /** 松开或取消时结束预览拖动，原生拖动由系统释放检测完成。@returns 无返回值。 */
  function onPointerUp(): void {
    origin.current = undefined;
    if (!pending.current) setDragging(false);
  }

  return {
    dragging,
    offset,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp },
    allowClick: () => !moved.current,
  };
}
