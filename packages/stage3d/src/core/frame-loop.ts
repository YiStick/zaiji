/** @file 按需调度 3D 绘制循环：支持运行期热切帧率、高刷屏 setTimeout+rAF 休眠唤醒与隐藏停帧。 */

/** 将帧率配置收敛为有效正数，非法值回退 30 FPS。 */
function normalizeFps(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 30;
}

/** 高刷屏剩余等待超过该阈值时先休眠再申请 VSync 帧，减少 144/240Hz 主线程空转唤醒。 */
const SLEEP_THRESHOLD_MS = 16;
/** 提前醒来衔接下一个 VSync 的缓冲毫秒数。 */
const SLEEP_WAKE_MARGIN_MS = 12;

/** 可唤醒 3D 帧循环控制柄。 */
export interface StageFrameLoop {
  readonly invalidate: () => void;
  readonly setFps: (nextFps: number) => void;
  readonly dispose: () => void;
}

/**
 * 创建可唤醒的 3D 绘制循环，页面隐藏或释放后停止申请新帧，并支持运行期热更新帧率上限。
 * @param draw 绘制一帧，接收有界的动画增量秒数与单调毫秒时间戳。
 * @param animated 当前是否需要连续动画；静态变化由 invalidate 主动唤醒。
 * @param transitioning 当前是否在动作过渡混合中（过渡期跟随显示刷新保证流畅）。
 * @param initialFps 初始常规帧率上限，默认 30。
 */
export function createStageFrameLoop(
  draw: (delta: number, time: number) => void,
  animated: () => boolean,
  transitioning: () => boolean = () => false,
  initialFps = 30,
): StageFrameLoop {
  let frame = 0;
  let sleepTimer: ReturnType<typeof setTimeout> | undefined;
  let previous = 0;
  let lastDraw = 0;
  let frameInterval = 1000 / normalizeFps(initialFps) - 0.5;
  let disposed = false;

  function clearSleep(): void {
    if (sleepTimer !== undefined) {
      clearTimeout(sleepTimer);
      sleepTimer = undefined;
    }
  }

  function invalidate(): void {
    if (disposed || document.hidden) return;
    clearSleep();
    if (!frame) frame = requestAnimationFrame(render);
  }

  function deferNext(remaining: number): void {
    if (disposed || document.hidden) return;
    if (remaining > SLEEP_THRESHOLD_MS) {
      clearSleep();
      sleepTimer = setTimeout(
        () => {
          sleepTimer = undefined;
          if (!disposed && !document.hidden && !frame) {
            frame = requestAnimationFrame(render);
          }
        },
        Math.max(1, Math.floor(remaining - SLEEP_WAKE_MARGIN_MS)),
      );
      return;
    }
    invalidate();
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    clearSleep();
    cancelAnimationFrame(frame);
    frame = 0;
    document.removeEventListener("visibilitychange", visibility);
  }

  function render(time: number): void {
    frame = 0;
    if (disposed || document.hidden) return;
    const continuous = animated();
    const elapsed = time - lastDraw;
    if (continuous && !transitioning() && elapsed < frameInterval) {
      deferNext(frameInterval - elapsed);
      return;
    }
    const delta = previous ? Math.min((time - previous) / 1000, 0.1) : 0;
    previous = continuous ? time : 0;
    lastDraw = time;
    try {
      draw(delta, time);
    } catch {
      dispose();
      return;
    }
    if (continuous && !disposed) invalidate();
  }

  function visibility(): void {
    clearSleep();
    cancelAnimationFrame(frame);
    frame = 0;
    previous = 0;
    invalidate();
  }

  document.addEventListener("visibilitychange", visibility);
  invalidate();
  return {
    invalidate,
    setFps(nextFps: number): void {
      frameInterval = 1000 / normalizeFps(nextFps) - 0.5;
    },
    dispose,
  };
}
