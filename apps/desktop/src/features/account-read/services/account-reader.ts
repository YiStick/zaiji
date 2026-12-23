/** @file 定义客户端读取接口；正式桌面实现按请求编号隔离实时进度。 */
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getClientCategoryLogger } from '../../../shared/logging/client-logger';
import type { AccountSnapshot, GameClient } from '../../../shared/types/account-types';
import type { BatchEvent, BatchProgress, BatchSummary } from '../model/read-batch';
import { readBatch } from '../model/read-batch';

/** 桌面读取与浏览器联调共用进度和结果结构。 */
export interface AccountReader {
  /** 区分真实读取与仅用于预览的模拟读取。 */
  readonly mode: 'desktop' | 'preview';
  /** 列出当前入口可读取的客户端。 */
  readonly detect: () => Promise<GameClient[]>;
  /** 按选定客户端读取，并返回真实或模拟的逐项进度。 */
  readonly read: (
    pids: number[],
    onUpdate: (update: BatchProgress<AccountSnapshot>) => void,
  ) => Promise<BatchSummary>;
}

/** 一次原生读取事件，只有请求编号相符时才交给本轮读取。 */
interface AccountReadEvent extends BatchEvent<AccountSnapshot> {
  /** 启动本轮原生读取时生成的唯一请求编号。 */
  requestId: string;
}

/**
 * 检测当前游戏进程，不在此处修改勾选或清空账号快照。
 * @returns 由原生层检测并核对的客户端列表。
 */
async function detectGameClients(): Promise<GameClient[]> {
  const logger = getClientCategoryLogger('reader');
  try {
    const clients = await invoke<GameClient[]>('list_game_clients');
    logger.info('检测游戏客户端完成', { context: { count: clients.length } });
    return clients;
  } catch (error) {
    logger.captureError(error, '检测游戏客户端失败');
    throw error;
  }
}

/**
 * 调用原生批量读取，并在成功或失败结束后清理进度监听。
 * @param pids 需要顺序读取的游戏进程编号。
 * @param onUpdate 接收本轮读取的进度与单项结果，不接收其他请求的事件。
 * @returns 本轮处理数量、失败数量与首个成功的进程编号。
 */
async function readGameAccounts(
  pids: number[],
  onUpdate: (update: BatchProgress<AccountSnapshot>) => void,
): Promise<BatchSummary> {
  const logger = getClientCategoryLogger('reader');
  /** requestId 隔离旧任务、其他窗口与当前批量读取的进度事件。 */
  const requestId = crypto.randomUUID();
  logger.info('发起批量账号数据读取', { context: { count: pids.length } });
  try {
    const summary = await readBatch<AccountSnapshot>(
      pids,
      () => invoke<BatchEvent<AccountSnapshot>[]>('read_batch_players', { pids, requestId }),
      (handler) =>
        listen<AccountReadEvent>('batch-read-progress', (event) => {
          if (event.payload.requestId === requestId) handler(event.payload);
        }),
      onUpdate,
    );
    if (summary.failed > 0) {
      logger.warn('批量账号读取存在失败项', {
        context: {
          requested: pids.length,
          completed: summary.completed,
          failed: summary.failed,
        },
      });
    } else {
      logger.info('批量账号读取完成', {
        context: {
          requested: pids.length,
          completed: summary.completed,
        },
      });
    }
    return summary;
  } catch (error) {
    logger.captureError(error, '批量账号数据读取失败', { count: pids.length });
    throw error;
  }
}

/** 正式客户端的默认读取实现，浏览器联调可替换为模拟来源。 */
export const desktopAccountReader: AccountReader = {
  mode: 'desktop',
  detect: detectGameClients,
  read: readGameAccounts,
};

/**
 * 将浏览器缺少桌面桥接的失败转为可理解的提示。
 * @param failure 检测或读取返回的异常。
 * @param mode 实际执行的读取来源。
 * @returns 给弹框显示的原因，保留桌面读取器返回的错误信息。
 */
export function describeAccountReaderError(failure: unknown, mode: AccountReader['mode']): string {
  if (mode === 'desktop' && failure instanceof TypeError) {
    /** host 按实际调用的 Tauri 注入接口判断，网页调试样例不需要伪造全局宿主。 */
    const host: (Window & { __TAURI_INTERNALS__?: { readonly invoke?: unknown } }) | undefined =
      typeof window === 'undefined' ? undefined : window;
    if (typeof host?.__TAURI_INTERNALS__?.invoke !== 'function') {
      return '当前页面运行在浏览器中。请在崽记桌面客户端中检测和读取游戏账号。';
    }
  }
  return failure instanceof Error ? failure.message : String(failure);
}
