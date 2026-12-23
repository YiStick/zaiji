/** @file 虚拟定位的原生调用封装；游戏内读写全部在原生层完成，这里只传递请求和状态。 */
import { invoke, isTauri } from '@tauri-apps/api/core';
import { getClientCategoryLogger } from '../../shared/logging/client-logger';
import type { GameClient } from '../../shared/types/account-types';

/** 对游戏进程可执行的四种操作：只读探测、写入、还原和对比当前值。 */
export type LocationAction = 'probe' | 'apply' | 'restore' | 'status';

/** 原生层返回的结果，status 取值见 location-messages。 */
export interface LocationOutcome {
  /** 脚本状态，例如 ok、busy、unsupported、character-changed。 */
  readonly status: string;
  /** 本客户端是否仍保留该窗口的写入记录，可用于判断能否还原。 */
  readonly applied: boolean;
  /** status 操作中，游戏内的定位是否仍等于最后一次写入。 */
  readonly matches?: boolean;
  /** 脚本异常时游戏内给出的异常类型和说明，仅用于排查。 */
  readonly error?: string;
  /** 不受支持时缺失的游戏内属性名称。 */
  readonly missing?: readonly string[];
  /** 操作后游戏内的定位记录（属性名 → 容器类型与两个数字，尚无定位为 null）。 */
  readonly current?: Readonly<Record<string, unknown>>;
  /** 本次写入或还原是否已通知游戏向服务端同步坐标。 */
  readonly synced?: boolean;
  /** 未能通知游戏同步坐标时的原因说明，仅用于提示与排查。 */
  readonly sync_error?: string;
}

/** 一次定位请求；坐标只在 apply 时提供。 */
interface LocationRequest {
  /** 目标游戏进程编号。 */
  readonly pid: number;
  /** 要执行的操作。 */
  readonly action: LocationAction;
  /** 纬度，十进制度数；仅 apply 需要，范围由原生层复核。 */
  readonly lat?: number;
  /** 经度，十进制度数；仅 apply 需要。 */
  readonly lng?: number;
}

/** 浏览器联调环境没有原生层，调用方据此提示而不是假装成功。 */
export const locationAvailable = (): boolean => isTauri();

/**
 * 对指定游戏窗口执行一次定位操作。
 * @param request 目标进程、操作和坐标。
 * @returns 原生层核对过归属的结果；组件缺失或超时抛出中文错误。
 */
export async function requestLocation(request: LocationRequest): Promise<LocationOutcome> {
  const logger = getClientCategoryLogger('reader');
  try {
    const outcome = await invoke<LocationOutcome>('desktop_location', { request });
    if (outcome.status !== 'ok') {
      logger.warn('虚拟定位原生操作返回非正常状态', {
        context: { action: request.action, status: outcome.status },
      });
    } else if (request.action === 'apply' || request.action === 'restore') {
      logger.info('虚拟定位操作完成', {
        context: { action: request.action, synced: outcome.synced ?? false },
      });
    }
    return outcome;
  } catch (error) {
    logger.captureError(error, '虚拟定位原生操作失败', { action: request.action });
    throw error;
  }
}

/** 检测当前可操作的游戏窗口。@returns 已核实的游戏客户端列表。 */
export function detectLocationClients(): Promise<GameClient[]> {
  return invoke<GameClient[]>('list_game_clients');
}
