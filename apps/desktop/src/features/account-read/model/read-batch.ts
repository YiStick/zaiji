/**
 * @file 汇总一次授权的批量读取事件，并在结束后补齐可能延迟的结果。
 */

/** 游戏读取器发来的单个客户端进度或结果。 */
export interface BatchEvent<T> {
  /** 游戏进程编号。 */
  pid: number;
  /** 读取器返回的状态。 */
  state: string;
  /** 成功读取的账号数据。 */
  data?: T;
  /** 失败时的错误说明。 */
  error?: string;
}

/** 向界面报告的批量读取进度及单项结果。 */
export interface BatchProgress<T> {
  /** 本次待处理的客户端数量。 */
  total: number;
  /** 已处理的客户端数量。 */
  completed: number;
  /** 已处理结果中的失败数量。 */
  failed: number;
  /** 正在读取的进程编号，空值表示当前没有正在处理的进程。 */
  currentPid: number | null;
  /** 完成读取的进程编号。 */
  pid?: number;
  /** 成功读取的账号数据。 */
  result?: T;
  /** 失败时的错误说明。 */
  error?: string;
}

/** 一轮批量读取结束后的汇总，不代替各账号的具体结果。 */
export interface BatchSummary {
  /** 本轮请求的客户端数量。 */
  total: number;
  /** 已收到最终状态的客户端数量。 */
  completed: number;
  /** 已完成结果中的失败数量。 */
  failed: number;
  /** 首个成功的进程编号；没有成功结果时为空。 */
  firstSuccess: number | null;
}

/**
 * 汇总一次批量读取，并在结束后移除事件监听。
 * @param pids 待读取的游戏进程编号。
 * @param execute 执行读取并返回最终结果。
 * @param subscribe 注册实时事件监听并返回取消函数。
 * @param onUpdate 接收读取进度和单项结果。
 * @returns 处理数量、失败数量和首个成功进程编号。
 */
export async function readBatch<T>(
  pids: number[],
  execute: () => Promise<BatchEvent<T>[]>,
  subscribe: (handler: (event: BatchEvent<T>) => void) => Promise<() => void>,
  onUpdate: (progress: BatchProgress<T>) => void,
): Promise<BatchSummary> {
  /**
   * completed、failed 和 firstSuccess 用于统计；processed 防止重复处理同一结果。
   */
  let completed = 0;
  let failed = 0;
  let firstSuccess: number | null = null;
  const processed = new Set<number>();
  /**
   * 处理提权读取器转发的单个读取状态。
   * @param event 提权读取器转发的进度或最终结果。
   * @returns 无返回值。
   */
  function handleEvent(event: BatchEvent<T>): void {
    if (!pids.includes(event.pid)) return;
    if (event.state === 'reading') {
      if (!processed.has(event.pid))
        onUpdate({ total: pids.length, completed, failed, currentPid: event.pid });
      return;
    }
    if (processed.has(event.pid) || !['success', 'failed'].includes(event.state)) return;
    processed.add(event.pid);
    completed += 1;
    if (event.state === 'success') {
      if (firstSuccess === null) firstSuccess = event.pid;
      onUpdate({
        total: pids.length,
        completed,
        failed,
        currentPid: null,
        pid: event.pid,
        result: event.data,
      });
    } else {
      failed += 1;
      onUpdate({
        total: pids.length,
        completed,
        failed,
        currentPid: null,
        pid: event.pid,
        error: event.error,
      });
    }
  }
  if (!pids.length) return { total: 0, completed: 0, failed: 0, firstSuccess: null };
  /**
   * unsubscribe 在任务结束或失败时移除事件监听，防止串任务。
   */
  const unsubscribe = await subscribe(handleEvent);
  try {
    /**
     * results 是读取器完成后的最终结果，补齐实时事件可能遗漏的项。
     */
    const results = await execute();
    results.forEach(handleEvent);
    return { total: pids.length, completed, failed, firstSuccess };
  } finally {
    unsubscribe();
  }
}
