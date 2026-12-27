/** @file 原生桌宠仅模型像素和已打开菜单接收鼠标；支持窗内静置采样退避、窗外退避与全屏自动休眠联动。 */
import { invoke } from '@tauri-apps/api/core';
import type { PetScene } from '../renderer/pet-scene';
import { isPetDesktop } from './pet-bridge';

/** 后端返回的窗口局部坐标与全屏休眠态；按键按住期间保持命中，避免拖拽中途丢失输入。 */
export interface PetPointer {
  /** 相对桌宠内容区的横纵坐标、按键态与全屏休眠态。 */
  x: number;
  y: number;
  pressed: boolean;
  fullscreen?: boolean;
}

/** 窗口内活跃采样、窗内静置采样退避、窗外移动/静置退避与全屏休眠检测间隔（毫秒）。 */
const ACTIVE_POLL_MS = 40;
const STATIONARY_INSIDE_POLL_MS = 160;
const OUTSIDE_POLL_MS = 120;
const IDLE_OUTSIDE_POLL_MS = 240;
const FULLSCREEN_POLL_MS = 500;
/** 浮层菜单选择器，兼容 FanMenu、旧上下文菜单与任意 ARIA 菜单节点。 */
const MENU_SELECTOR = '.z-fan-menu, .pet-context-menu, [role="menu"]';
/** 菜单包围盒外扩安全边距（像素），覆盖虚线外环、阴影与 hover 放大区域。 */
export const MENU_HIT_PADDING_PX = 10;

/** 检查菜单覆盖范围；仅已打开且可见的菜单是模型以外的交互区域。@param pointer 鼠标位置。@returns 是否在菜单安全边界内。 */
export function overMenu(pointer: Pick<PetPointer, 'x' | 'y'>): boolean {
  return Array.from(document.querySelectorAll<HTMLElement>(MENU_SELECTOR)).some((menu) => {
    const { left, right, top, bottom } = menu.getBoundingClientRect();
    return (
      right > left &&
      bottom > top &&
      pointer.x >= left - MENU_HIT_PADDING_PX &&
      pointer.x <= right + MENU_HIT_PADDING_PX &&
      pointer.y >= top - MENU_HIT_PADDING_PX &&
      pointer.y <= bottom + MENU_HIT_PADDING_PX
    );
  });
}

/** 判断新增 DOM 节点是否为浮层菜单或其宿主容器。@param node 新增节点。@returns 是否包含菜单节点。 */
function isMenuNode(node: Node): boolean {
  return (
    node instanceof HTMLElement &&
    (node.matches(MENU_SELECTOR) || node.querySelector(MENU_SELECTOR) !== null)
  );
}

/** 根据连续窗外采样次数返回退避间隔。@param streak 连续窗外次数。@returns 毫秒间隔。 */
function outsideDelay(streak: number): number {
  return streak >= 4 ? IDLE_OUTSIDE_POLL_MS : streak >= 2 ? OUTSIDE_POLL_MS : ACTIVE_POLL_MS;
}

/** 主动恢复桌宠窗口为可点击态，防止卸载、切皮或回退 2D 立绘后遗留鼠标穿透锁死。 */
export function resetPetPassthrough(): void {
  if (isPetDesktop()) {
    void Promise.resolve(invoke('set_pet_passthrough', { ignore: false })).catch(() => undefined);
  }
}

/**
 * 用自适应全局坐标恢复透明窗口交互，按真实画面 Alpha 切换原生穿透，并联动全屏/锁屏休眠。
 * @param canvas 桌宠角色画布。
 * @param scene 提供绘制后命中检测的场景。
 * @param failed 原生查询或穿透失败的反馈。
 * @param onFullscreenChange 全屏/锁屏休眠状态变化时的可选回调。
 * @returns 停止查询的方法。
 */
export function startPetPassthrough(
  canvas: HTMLCanvasElement,
  scene: PetScene,
  failed: (reason: string) => void,
  onFullscreenChange?: (occluded: boolean) => void,
): () => void {
  if (!isPetDesktop()) return () => {};
  let active = true;
  let ignored: boolean | undefined;
  let fullscreen = false;
  let busy = false;
  let menuWakePending = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let outsideStreak = 0;
  let insideStreak = 0;
  let lastVisible: boolean | undefined;
  let lastPoint: Pick<PetPointer, 'x' | 'y'> = { x: Number.NaN, y: Number.NaN };
  let cachedBounds: DOMRect | null = null;

  /** 上报穿透异常（组件卸载后静默）。@param reason 原始异常对象。@returns 无返回值。 */
  function reportError(reason: unknown): void {
    if (active) failed(`桌宠点击穿透不可用：${String(reason)}`);
  }

  const observer =
    typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => (cachedBounds = null)) : null;
  observer?.observe(canvas);

  /** 原生切换完成后再进行下一轮。@param ignore 是否穿透鼠标。@returns 完成任务。 */
  async function apply(ignore: boolean): Promise<void> {
    if (!active || ignored === ignore) return;
    await invoke('set_pet_passthrough', { ignore });
    ignored = ignore;
  }

  /** 同步全屏/锁屏状态变化至渲染暂停控制器。@param next 最新全屏态。@returns 无返回值。 */
  function syncFullscreen(next: boolean): void {
    if (fullscreen === next) return;
    fullscreen = next;
    onFullscreenChange?.(next);
  }

  /** 按当前活跃态安排下一轮查询；页面隐藏时暂停。@param delay 间隔毫秒。@returns 无返回值。 */
  function schedule(delay: number): void {
    if (!active || document.hidden) return;
    clearTimeout(timer);
    timer = setTimeout(() => void poll(), delay);
  }

  /** 菜单刚挂载时清零退避、立即解除穿透并触发即时轮询。@returns 完成任务。 */
  async function wakeForMenu(): Promise<void> {
    if (!active || document.hidden) return;
    outsideStreak = 0;
    insideStreak = 0;
    clearTimeout(timer);
    if (busy) {
      menuWakePending = true;
      return;
    }
    menuWakePending = false;
    if (ignored === true && !fullscreen) {
      busy = true;
      await apply(false).catch(reportError);
      busy = false;
    }
    void poll();
  }

  const menuObserver =
    typeof MutationObserver !== 'undefined' && document.body
      ? new MutationObserver((records) => {
          if (records.some((r) => Array.from(r.addedNodes).some(isMenuNode))) void wakeForMenu();
        })
      : null;
  menuObserver?.observe(document.body, { childList: true });

  /** 读取鼠标并按需请求真实像素；全屏态与静置态自动退避以减少 IPC 与 GPU 停顿。@returns 本轮查询任务。 */
  async function poll(): Promise<void> {
    if (!active || busy || document.hidden) return;
    busy = true;
    let nextDelay = ACTIVE_POLL_MS;
    try {
      const pointer = await invoke<PetPointer>('get_pet_pointer');
      if (!active) return;
      syncFullscreen(Boolean(pointer.fullscreen));
      if (fullscreen) {
        outsideStreak = 0;
        insideStreak = 0;
        await apply(true);
        nextDelay = FULLSCREEN_POLL_MS;
        return;
      }
      const moved = pointer.x !== lastPoint.x || pointer.y !== lastPoint.y;
      lastPoint = pointer;
      if (pointer.pressed) return;
      if (!cachedBounds || cachedBounds.right <= cachedBounds.left) {
        cachedBounds = canvas.getBoundingClientRect();
      }
      if (overMenu(pointer)) {
        outsideStreak = 0;
        insideStreak = 0;
        await apply(false);
        return;
      }
      const { left, top, right, bottom } = cachedBounds;
      if (pointer.x < left || pointer.y < top || pointer.x >= right || pointer.y >= bottom) {
        insideStreak = 0;
        await apply(true);
        outsideStreak = moved ? 1 : outsideStreak + 1;
        if (ignored === true) nextDelay = outsideDelay(outsideStreak);
        return;
      }
      outsideStreak = 0;
      await new Promise<void>((resolve) => {
        let settled = false;
        const done = (): void => {
          if (!settled) ((settled = true), clearTimeout(guardTimer), resolve());
        };
        const guardTimer = setTimeout(done, 250);
        scene.hitTest(pointer.x - left, pointer.y - top, (visible) => {
          if (settled) return;
          // 命中回调返回后立即取消兜底定时器，避免后续异步 set_pet_passthrough 与下一轮 poll 交错。
          clearTimeout(guardTimer);
          insideStreak = moved || lastVisible !== visible ? 0 : insideStreak + 1;
          lastVisible = visible;
          if (insideStreak >= 3) nextDelay = STATIONARY_INSIDE_POLL_MS;
          void apply(!visible).catch(reportError).finally(done);
        });
      });
    } catch (reason) {
      reportError(reason);
    } finally {
      busy = false;
      if (menuWakePending) void wakeForMenu();
      else schedule(nextDelay);
    }
  }

  const onVisibility = (): void => {
    clearTimeout(timer);
    if (!document.hidden) ((outsideStreak = 0), (insideStreak = 0), void poll());
  };
  document.addEventListener('visibilitychange', onVisibility);
  void poll();
  return () => {
    active = false;
    syncFullscreen(false);
    clearTimeout(timer);
    observer?.disconnect();
    menuObserver?.disconnect();
    document.removeEventListener('visibilitychange', onVisibility);
    if (ignored !== false) resetPetPassthrough();
  };
}
