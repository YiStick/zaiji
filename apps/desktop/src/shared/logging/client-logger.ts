/** @file 客户端结构化日志单例：桥接 @zaiji/logger 与 Tauri 滚动落盘及全局异常捕获。 */
import { invoke } from '@tauri-apps/api/core';
import type { LogCategory, LogRecord } from '@zaiji/logger';
import {
  createConsoleTransport,
  createLogger,
  createTauriBatchTransport,
  isWorkerLogEnvelope,
} from '@zaiji/logger';

/** 判断当前环境是否挂载了桌面端 Tauri IPC 运行时。 */
function hasTauriRuntime(): boolean {
  return typeof window !== 'undefined' && Object.hasOwn(window, '__TAURI_INTERNALS__');
}

/** 将批量日志记录转发至 Tauri 原生 `append_client_logs` 命令。 */
async function sendBatchToTauri(entries: readonly LogRecord[]): Promise<void> {
  if (!hasTauriRuntime() || entries.length === 0) return;
  await invoke('append_client_logs', { entries });
}

const tauriTransport = createTauriBatchTransport({
  sendBatch: sendBatchToTauri,
  batchSize: 20,
  flushIntervalMs: 1500,
});

/** 全局客户端根日志器实例。 */
export const clientLogger = createLogger({
  minLevel: 'INFO',
  transports: [createConsoleTransport(), tauriTransport],
});

/** 获取指定业务分类的客户端子日志器。 */
export function getClientCategoryLogger(category: LogCategory) {
  return clientLogger.category(category);
}

/** 识别并转发来自 Web Worker 传输通道的结构化日志信封至主线程日志器；命中返回 true。 */
export function forwardWorkerLogEnvelope(data: unknown): boolean {
  if (!isWorkerLogEnvelope(data)) return false;
  const { level, category, message, code, retryable, context, breadcrumbs, timestamp } =
    data.record;
  const mergedContext =
    breadcrumbs && breadcrumbs.length > 0
      ? { ...(context ?? {}), workerTimestamp: timestamp, workerBreadcrumbs: breadcrumbs }
      : context;
  clientLogger.log(level, category, message, {
    ...(code !== undefined ? { code } : {}),
    ...(retryable !== undefined ? { retryable } : {}),
    ...(mergedContext !== undefined ? { context: mergedContext } : {}),
  });
  return true;
}

let handlersInstalled = false;

/** 注册全局未捕获异常与 Promise 拒绝监听，确保前端崩溃立即写入 error 日志。 */
export function installGlobalErrorHandlers(): void {
  if (handlersInstalled || typeof window === 'undefined') return;
  handlersInstalled = true;
  const uiLogger = clientLogger.category('ui');

  window.addEventListener('error', (event) => {
    uiLogger.captureError(event.error ?? event.message, '未捕获窗口异常', {
      filename: event.filename,
      lineno: event.lineno,
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    uiLogger.captureError(event.reason, '未处理异步拒绝');
  });

  window.addEventListener('pagehide', () => {
    void clientLogger.flush();
  });
}

/** 调用原生命令在资源管理器打开本地日志目录。 */
export async function openClientLogsDirectory(): Promise<string> {
  if (!hasTauriRuntime()) return '';
  return invoke<string>('open_logs_directory');
}

/** 调用原生命令聚合导出脱敏 `.zip` 诊断包并返回保存路径。 */
export async function exportClientDiagnosticBundle(destination = ''): Promise<string> {
  if (!hasTauriRuntime()) return '';
  await clientLogger.flush();
  return invoke<string>('export_diagnostic_bundle', { destination });
}
