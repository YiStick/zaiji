/** @file 原生桌宠点击穿透控制器：支持 3D Alpha 像素级命中、2D 立绘包围盒穿透、在途序号防竞态与全屏自动休眠联动。 */
import { invoke } from '@tauri-apps/api/core';
import type { PetScene } from '../renderer/pet-scene';
import { isPetDesktop } from './pet-bridge';
import {
  ACTIVE_POLL_MS,
  FULLSCREEN_POLL_MS,
  MENU_HIT_PADDING_PX,
  STATIONARY_INSIDE_POLL_MS,
  isMenuNode,
  outsideDelay,
  overMenu,
  resolveFallbackHitRect,
  runSceneHitTest,
  type HitRect,
  type PetPointer,
} from './pet-passthrough-hit';

export { MENU_HIT_PADDING_PX, overMenu, resolveFallbackHitRect, type PetPointer };

/** 主动恢复桌宠窗口为可点击态，防止卸载或切皮后遗留鼠标穿透锁死。 */
export function resetPetPassthrough(): void {
  if (isPetDesktop()) {
    void Promise.resolve(invoke('set_pet_passthrough', { ignore: false })).catch(() => undefined);
  }
}

/**
 * 启动桌宠透明窗口点击穿透与全屏休眠轮询；`scene` 为 `null` 时按 2D 静态立绘包围盒维持透明空白区穿透。
 * @param target 桌宠 3D 画布或 2D 回退立绘宿主元素。
 * @param scene 提供绘制后 Alpha 命中检测的 3D 场景（2D 立绘回退模式传 `null`）。
 * @param failed 原生查询或穿透失败的反馈回调。
 * @param onFullscreenChange 全屏/锁屏休眠状态变化时的可选回调。
 * @returns 停止查询并无条件复位可点击态的清理函数。
 */
export function startPetPassthrough(
  target: HTMLElement,
  scene: PetScene | null,
  failed: (reason: string) => void,
  onFullscreenChange?: (occluded: boolean) => void,
): () => void {
  if (!isPetDesktop()) return () => {};
  let [active, fullscreen, busy, menuWakePending] = [true, false, false, false];
  let [ignored, pendingIgnore] = [
    undefined as boolean | undefined,
    undefined as boolean | undefined,
  ];
  let [applySeq, outsideStreak, insideStreak] = [0, 0, 0];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastVisible: boolean | undefined;
  let lastPoint: Pick<PetPointer, 'x' | 'y'> = { x: Number.NaN, y: Number.NaN };
  let cachedBounds: HitRect | null = null;

  /** 上报穿透异常（组件卸载后静默）。@param reason 原始异常。 */
  function reportError(reason: unknown): void {
    if (active) failed(`桌宠点击穿透不可用：${String(reason)}`);
  }

  const observer =
    typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => (cachedBounds = null)) : null;
  observer?.observe(target);

  /** 在 `await invoke` 前记录在途意图序号，消除乱序回包与停止瞬间的在途穿透锁死竞态。@param ignore 是否穿透。 */
  async function apply(ignore: boolean): Promise<void> {
    if (!active) return;
    if (pendingIgnore === ignore || (pendingIgnore === undefined && ignored === ignore)) return;
    const seq = ++applySeq;
    pendingIgnore = ignore;
    try {
      await invoke('set_pet_passthrough', { ignore });
      if (seq === applySeq) {
        ignored = ignore;
        pendingIgnore = undefined;
      }
      if (!active && ignore) resetPetPassthrough();
    } catch (err) {
      if (seq === applySeq) pendingIgnore = undefined;
      throw err;
    }
  }

  /** 同步全屏/锁屏状态变化至渲染暂停控制器。@param next 最新全屏态。 */
  function syncFullscreen(next: boolean): void {
    if (fullscreen !== next) ((fullscreen = next), onFullscreenChange?.(next));
  }

  /** 按当前活跃态安排下一轮查询；页面隐藏时暂停。@param delay 间隔毫秒。 */
  function schedule(delay: number): void {
    if (!active || document.hidden) return;
    clearTimeout(timer);
    timer = setTimeout(() => void poll(), delay);
  }

  /** 菜单刚挂载时清零退避、立即解除穿透并触发即时轮询。 */
  async function wakeForMenu(): Promise<void> {
    if (!active || document.hidden) return;
    [outsideStreak, insideStreak] = [0, 0];
    clearTimeout(timer);
    if (busy) {
      menuWakePending = true;
      return;
    }
    menuWakePending = false;
    if ((ignored === true || pendingIgnore === true) && !fullscreen) {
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
  menuObserver?.observe(document.body, { childList: true, subtree: true });

  /** 读取鼠标并按 3D Alpha 或 2D 立绘包围盒切换穿透；全屏态与静置态自动退避。 */
  async function poll(): Promise<void> {
    if (!active || busy || document.hidden) return;
    busy = true;
    let nextDelay = ACTIVE_POLL_MS;
    try {
      const pointer = await invoke<PetPointer | undefined>('get_pet_pointer');
      if (!active || !pointer || typeof pointer.x !== 'number' || typeof pointer.y !== 'number') {
        return;
      }
      syncFullscreen(Boolean(pointer.fullscreen));
      if (fullscreen) {
        [outsideStreak, insideStreak] = [0, 0];
        await apply(true);
        nextDelay = FULLSCREEN_POLL_MS;
        return;
      }
      const moved = pointer.x !== lastPoint.x || pointer.y !== lastPoint.y;
      lastPoint = pointer;
      if (pointer.pressed) return;
      if (overMenu(pointer)) {
        [outsideStreak, insideStreak] = [0, 0];
        await apply(false);
        return;
      }
      const bounds = scene
        ? cachedBounds && cachedBounds.right > cachedBounds.left
          ? cachedBounds
          : (cachedBounds = target.getBoundingClientRect())
        : resolveFallbackHitRect(target);
      const { left, top, right, bottom } = bounds;
      if (pointer.x < left || pointer.y < top || pointer.x >= right || pointer.y >= bottom) {
        insideStreak = 0;
        await apply(true);
        outsideStreak = moved ? 1 : outsideStreak + 1;
        if (ignored === true) nextDelay = outsideDelay(outsideStreak);
        return;
      }
      outsideStreak = 0;
      if (!scene) {
        insideStreak = moved || lastVisible !== true ? 0 : insideStreak + 1;
        lastVisible = true;
        if (insideStreak >= 3) nextDelay = STATIONARY_INSIDE_POLL_MS;
        await apply(false);
        return;
      }
      await runSceneHitTest(scene, pointer.x - left, pointer.y - top, async (visible) => {
        insideStreak = moved || lastVisible !== visible ? 0 : insideStreak + 1;
        lastVisible = visible;
        if (insideStreak >= 3) nextDelay = STATIONARY_INSIDE_POLL_MS;
        await apply(!visible).catch(reportError);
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
    resetPetPassthrough();
  };
}
