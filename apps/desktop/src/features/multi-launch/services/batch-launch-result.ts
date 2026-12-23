/** @file 根据实际完成阶段生成批量启动结果，不把尺寸失败描述为进程启动失败。 */

/** 本轮已确认的进程、可见、尺寸和排列结果。 */
interface BatchLaunchResult {
  /** 是否取消后续创建，以及尺寸通过、创建成功和主窗口可见数。 */ cancelled: boolean;
  ready: number;
  started: number;
  visible: number;
  /** 最终排列是否完成，以及未通过尺寸确认的可见窗口数。 */ arranged: boolean;
  unconfirmed: number;
  /** 已按显示精度格式化的总秒数。 */ seconds: string;
}

/** 生成准确的本轮结果文案。@param result 已完成阶段与真实数量。@returns 一条结果提示。 */
export function batchLaunchResult(result: BatchLaunchResult): string {
  if (result.cancelled)
    return `已取消尚未启动的窗口，已就绪 ${result.ready} 个，用时 ${result.seconds} 秒。`;
  if (!result.arranged)
    return `已启动 ${result.started} 个窗口，已显示 ${result.visible} 个，用时 ${result.seconds} 秒；自动排列未完成，请查看排列区域提示。`;
  if (result.unconfirmed > 0)
    return `已启动 ${result.started} 个窗口并应用排列方案；${result.unconfirmed} 个窗口尺寸未确认，用时 ${result.seconds} 秒。`;
  return `启动队列已完成，已就绪 ${result.ready} 个窗口，用时 ${result.seconds} 秒。`;
}
