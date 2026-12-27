/** @file 桌面端批量异步落盘、ERROR 立即刷盘与指数退避三态熔断传输通道（控制反转注入 IPC）。 */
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
  /** 发送受阻时内存队列最大积压上限，默认 500（超限丢弃最旧记录防泄漏）。 */
  readonly maxQueueSize?: number;
  /** 连续失败自动退避重试的最大次数上限，默认 5（达上限后进入熔断冷却期）。 */
  readonly maxConsecutiveFailures?: number;
  /** 触发熔断后的冷却窗口毫秒数，默认按最大退避窗口收敛（上限 60 秒）。 */
  readonly circuitCooldownMs?: number;
}

/** 失败退避与默认熔断冷却的最大单次间隔上限（60 秒）。 */
const MAX_BACKOFF_MS = 60_000;

/**
 * 创建支持常规缓冲合并、ERROR 立即刷盘、严格退避保护与半开探测熔断的桌面传输通道。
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
  const circuitCooldownMs = Math.max(
    flushIntervalMs,
    options.circuitCooldownMs ??
      Math.min(MAX_BACKOFF_MS, flushIntervalMs * 2 ** maxConsecutiveFailures),
  );

  const queue: LogRecord[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let activeFlush: Promise<void> | null = null;
  let flushPending = false;
  let consecutiveFailures = 0;
  let nextRetryAt = 0;
  let circuitOpenUntil = 0;
  let pendingCooldownProbe = false;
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
        nextRetryAt = 0;
        void triggerFlush();
      }, delayMs);
    }
  }

  /** 将当前队列切片送往宿主落盘，失败时放回未超限部分并进入严格退避或熔断冷却。 */
  async function drainQueue(): Promise<boolean> {
    clearTimer();
    nextRetryAt = 0;
    if (disposed || queue.length === 0) return true;
    const batch = queue.splice(0, queue.length);
    try {
      await options.sendBatch(batch);
      consecutiveFailures = 0;
      circuitOpenUntil = 0;
      pendingCooldownProbe = false;
      return true;
    } catch {
      const wasOpen = consecutiveFailures >= maxConsecutiveFailures;
      consecutiveFailures += 1;
      const space = Math.max(0, maxQueueSize - queue.length);
      if (space > 0 && !disposed) {
        queue.unshift(...batch.slice(-space));
      }
      const now = Date.now();
      clearTimer();
      if (consecutiveFailures < maxConsecutiveFailures) {
        const backoff = Math.min(
          flushIntervalMs * 2 ** (consecutiveFailures - 1),
          MAX_BACKOFF_MS,
        );
        nextRetryAt = now + backoff;
        scheduleTimer(backoff);
      } else {
        circuitOpenUntil = now + circuitCooldownMs;
        // 首次跳入熔断或冷却期内有新日志写入时，排定一次冷却到期自动探测以防静默滞留；若空闲探测仍失败则静默等待新写入，杜绝死盘无限轮询。
        if (!wasOpen || pendingCooldownProbe) {
          pendingCooldownProbe = false;
          scheduleTimer(circuitCooldownMs);
        }
      }
      return false;
    }
  }

  /** 串行化并合并并发刷盘任务；半开探测成功恢复时自动排空或定时续刷飞行期内入队的新日志。 */
  function triggerFlush(): Promise<void> {
    if (disposed) return Promise.resolve();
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
        } while (flushPending && queue.length > 0 && !disposed);
      } finally {
        activeFlush = null;
        if (
          !disposed &&
          queue.length > 0 &&
          consecutiveFailures === 0 &&
          timer === null
        ) {
          if (
            queue.length >= batchSize ||
            queue.some((item) => item.level === "ERROR")
          ) {
            void triggerFlush();
          } else {
            scheduleTimer();
          }
        }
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

      const now = Date.now();
      // 熔断开启期：冷却未满前仅环形入队并确保到期单次自动探测定时器在位；冷却已满后立即放行单次 Half-Open 探测。
      if (consecutiveFailures >= maxConsecutiveFailures) {
        if (activeFlush !== null) {
          pendingCooldownProbe = true;
        } else if (now >= circuitOpenUntil && timer === null) {
          pendingCooldownProbe = false;
          void triggerFlush();
        } else if (timer === null) {
          pendingCooldownProbe = false;
          scheduleTimer(Math.max(1, circuitOpenUntil - now));
        }
        return;
      }
      // 指数退避等待期：严禁因满批或新 ERROR 提前取消退避定时器造成重试风暴。
      if (consecutiveFailures > 0 && (timer !== null || now < nextRetryAt)) {
        scheduleTimer(Math.max(1, nextRetryAt - now));
        return;
      }
      if (record.level === "ERROR" || queue.length >= batchSize) {
        void triggerFlush();
      } else if (activeFlush === null) {
        scheduleTimer();
      }
    },
    flush(): Promise<void> {
      if (disposed) return Promise.resolve();
      clearTimer();
      consecutiveFailures = 0;
      nextRetryAt = 0;
      circuitOpenUntil = 0;
      pendingCooldownProbe = false;
      return triggerFlush();
    },
    dispose(): void {
      disposed = true;
      clearTimer();
      nextRetryAt = 0;
      circuitOpenUntil = 0;
      pendingCooldownProbe = false;
      queue.length = 0;
    },
  };
}
