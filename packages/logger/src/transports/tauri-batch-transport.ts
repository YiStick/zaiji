/** @file 桌面端批量异步落盘与 ERROR 立即同步刷盘传输通道（通过控制反转注入 IPC）。 */
import type { LogRecord, LogTransport } from "../types.ts";

/** 由客户端壳层注入的批量落盘函数（如调用 Tauri append_client_logs 命令）。 */
export type BatchLogSender = (entries: readonly LogRecord[]) => Promise<void>;

/** 批量落盘通道配置项。 */
export interface TauriBatchTransportOptions {
  /** 注入的底层异步发送函数（不耦合 @tauri-apps/api）。 */
  readonly sendBatch: BatchLogSender;
  /** 常规日志触发批量发送的条数阈值，默认 20。 */
  readonly batchSize?: number;
  /** 常规日志定时刷盘间隔毫秒数，默认 1500ms。 */
  readonly flushIntervalMs?: number;
  /** 发送受阻时内存队列最大积压上限，默认 500（超限丢弃最旧常规记录防泄漏）。 */
  readonly maxQueueSize?: number;
  /** 连续失败自动退避重试的最大次数上限，默认 5（达上限后停止后台空转，直到下次新写入或显式 flush）。 */
  readonly maxConsecutiveFailures?: number;
}

/** 失败退避定时器的最大单次间隔上限（60 秒）。 */
const MAX_BACKOFF_MS = 60_000;

/**
 * 创建支持常规缓冲合并、ERROR 立即刷盘与失败指数退避的桌面传输通道。
 * @param options 批量落盘参数与回调。
 * @returns TauriBatch 传输通道实例。
 */
export function createTauriBatchTransport(
  options: TauriBatchTransportOptions,
): LogTransport {
  const batchSize = Math.max(1, options.batchSize ?? 20);
  const flushIntervalMs = Math.max(50, options.flushIntervalMs ?? 1500);
  const maxQueueSize = Math.max(batchSize, options.maxQueueSize ?? 500);
  const maxConsecutiveFailures = Math.max(
    1,
    options.maxConsecutiveFailures ?? 5,
  );

  const queue: LogRecord[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let activeFlush: Promise<void> | null = null;
  let flushPending = false;
  let consecutiveFailures = 0;
  let disposed = false;

  /** 清理挂起的定时刷盘句柄。 */
  function clearTimer(): void {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  /** 若通道未释放、队列非空且尚未排期，按指定毫秒间隔调度一次延迟刷盘。 */
  function scheduleTimer(delayMs = flushIntervalMs): void {
    if (!disposed && timer === null && queue.length > 0) {
      timer = setTimeout(() => {
        timer = null;
        void triggerFlush();
      }, delayMs);
    }
  }

  /** 将当前队列切片送往宿主落盘，失败时放回未超限部分并按指数退避有界重试。 */
  async function drainQueue(): Promise<boolean> {
    clearTimer();
    if (queue.length === 0) return true;
    const batch = queue.splice(0, queue.length);
    try {
      await options.sendBatch(batch);
      consecutiveFailures = 0;
      return true;
    } catch {
      consecutiveFailures += 1;
      const space = Math.max(0, maxQueueSize - queue.length);
      if (space > 0) {
        queue.unshift(...batch.slice(-space));
      }
      if (consecutiveFailures < maxConsecutiveFailures) {
        const backoff = Math.min(
          flushIntervalMs * 2 ** (consecutiveFailures - 1),
          MAX_BACKOFF_MS,
        );
        scheduleTimer(backoff);
      }
      return false;
    }
  }

  /** 串行化并合并并发刷盘任务；在退出循环前同步清空 activeFlush，彻底消除微任务窗口滞留。 */
  function triggerFlush(): Promise<void> {
    if (activeFlush) {
      flushPending = true;
      return activeFlush;
    }
    const run = (async () => {
      try {
        do {
          flushPending = false;
          const ok = await drainQueue();
          if (!ok) break;
        } while (flushPending && queue.length > 0);
      } finally {
        activeFlush = null;
      }
    })();
    activeFlush = run;
    return run;
  }

  return {
    name: "tauri-batch",
    write(record: LogRecord): void {
      if (disposed) return;
      if (queue.length >= maxQueueSize) {
        queue.shift();
      }
      queue.push(record);
      // 仅在熔断已触发且无活跃/挂起重试时由新写入重新激活，避免退避窗口内常规日志重置退避计数。
      if (
        consecutiveFailures >= maxConsecutiveFailures &&
        timer === null &&
        activeFlush === null
      ) {
        consecutiveFailures = 0;
      }
      if (record.level === "ERROR" || queue.length >= batchSize) {
        void triggerFlush();
      } else {
        scheduleTimer();
      }
    },
    flush(): Promise<void> {
      consecutiveFailures = 0;
      return triggerFlush();
    },
    dispose(): void {
      disposed = true;
      clearTimer();
    },
  };
}
