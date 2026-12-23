/** @file 封装感知页面可见性的定时轮询器，窗口隐藏或最小化时暂停定时器并在恢复可见后立即补查。 */

/** 启动受页面可见性控制的周期任务。
 * @param task 每次触发执行的轮询回调。
 * @param intervalMs 可见状态下的轮询周期（毫秒）。
 * @returns 清理监听器与定时器的停止函数。
 */
export function startVisibilityPoller(task: () => void, intervalMs: number): () => void {
  /** timer 记录当前活动定时器编号，隐藏期间清零避免空转。 */
  let timer: number | undefined;
  /** 仅在页面可见且未启动定时器时注册周期调度。@returns 无返回值。 */
  const startTimer = (): void => {
    if (timer === undefined && !document.hidden) {
      timer = window.setInterval(task, intervalMs);
    }
  };
  /** 响应页面可见性变化：隐藏时暂停定时器，恢复可见后立即同步并重启周期。@returns 无返回值。 */
  const onVisibility = (): void => {
    if (document.hidden) {
      if (timer !== undefined) {
        window.clearInterval(timer);
        timer = undefined;
      }
      return;
    }
    task();
    startTimer();
  };
  document.addEventListener('visibilitychange', onVisibility);
  if (!document.hidden) {
    task();
    startTimer();
  }
  return () => {
    document.removeEventListener('visibilitychange', onVisibility);
    if (timer !== undefined) window.clearInterval(timer);
  };
}
