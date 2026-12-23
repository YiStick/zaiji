/** @file 生成原生连续初始化的受控协议结果，不触及真实进程和窗口。 */

/** 创建精确尺寸完成或已可见但尺寸失败的结果。
 * @param width 客户区目标宽度。
 * @param height 客户区目标高度。
 * @param error 可选的尺寸失败信息。
 * @returns 具有独立原生计时的桥接结果。
 */
export function startupOutcome(width = 1280, height = 720, error: string | null = null) {
  return {
    visible: true,
    placed: false,
    resize: error ? null : { client_width: width, client_height: height },
    error,
    timing: {
      worker_queue_ms: 1,
      wait_ms: 100,
      queue_ms: 0,
      resize_ms: 751,
      visible_ms: 101,
      total_ms: 852,
    },
  };
}
