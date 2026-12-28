/** @file 虚拟定位的原生调用封装、跨切页单飞串行队列与跨面板选点世代同步。 */
import { invoke, isTauri } from '@tauri-apps/api/core';
import { getClientCategoryLogger } from '../../shared/logging/client-logger';
import type { GameClient } from '../../shared/types/account-types';
import { describeStatus, type MessageTone } from './location-presets';

/** 对游戏进程可执行的四种操作：只读探测、写入、还原和对比当前值。 */
export type LocationAction = 'probe' | 'apply' | 'restore' | 'status';

/** 原生层返回的结果，status 取值见 location-presets。 */
export interface LocationOutcome {
  /** 脚本状态，例如 ok、busy、unsupported、character-changed。 */
  readonly status: string;
  /** 本客户端或游戏进程内是否仍保留该窗口的写入还原记录。 */
  readonly applied: boolean;
  /** status 操作在有目标基线时，游戏内的定位是否仍等于最后一次写入。 */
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

/** 模块级单飞串行队列，保证切页卸载立即重进时新实例自动衔接上一笔在途原生调用，不撞后端 Flight 单飞锁。 */
let locationFlightTail: Promise<void> = Promise.resolve();

/** 跨面板（地图选点/搜索框/LBS 地标/历史收藏/手填经纬度）共享选点世代号，作废早先发起的慢地理编码回包。 */
let selectionEpoch = 0;

/** 递增跨面板选点世代号，作废所有在途慢地理编码或地点检索回包。@returns 最新世代号。 */
export function bumpLocationSelectionEpoch(): number {
  selectionEpoch += 1;
  return selectionEpoch;
}

/** 读取当前跨面板选点世代号。@returns 当前世代号。 */
export function getLocationSelectionEpoch(): number {
  return selectionEpoch;
}

/** 浏览器联调环境没有原生层，调用方据此提示而不是假装成功。 */
export const locationAvailable = (): boolean => isTauri();

/**
 * 对指定游戏窗口串行执行一次定位操作（前端单飞排队衔接后端 Flight::enter）。
 * @param request 目标进程、操作和坐标。
 * @returns 原生层核对过归属的结果；组件缺失或超时抛出中文错误。
 */
export function requestLocation(request: LocationRequest): Promise<LocationOutcome> {
  const logger = getClientCategoryLogger('reader');
  const prev = locationFlightTail;
  let release!: () => void;
  locationFlightTail = new Promise<void>((resolve) => {
    release = resolve;
  });
  return prev.then(async () => {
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
    } finally {
      release();
    }
  });
}

/** 检测当前可操作的游戏窗口。@returns 已核实的游戏客户端列表。 */
export function detectLocationClients(): Promise<GameClient[]> {
  return invoke<GameClient[]>('list_game_clients');
}

/** 剔除已退出进程遗留的状态键值，无变化时复用原引用避免重渲染。@param record 原映射。@param alivePids 存活 PID 集。@returns 裁剪后映射。 */
export function pruneExitedPidRecord<T>(
  record: Record<number, T>,
  alivePids: ReadonlySet<number>,
): Record<number, T> {
  let changed = false;
  const next: Record<number, T> = {};
  for (const [key, val] of Object.entries(record)) {
    const pid = Number(key);
    if (alivePids.has(pid)) next[pid] = val;
    else changed = true;
  }
  return changed ? next : record;
}

/** 将单窗口原生返回结果转换为面向用户的提示对象。@param outcome 原生定位返回。@returns 文案与语气。 */
export function resolveLocationOutcomeNotice(outcome: LocationOutcome): {
  readonly tone: MessageTone;
  readonly text: string;
} {
  if (outcome.status === 'ok' && Boolean(outcome.applied) && outcome.matches === false) {
    return { tone: 'warn', text: '游戏已重新获取定位并覆盖了写入的位置，需要时请重新应用。' };
  }
  if (outcome.status === 'ok' && outcome.synced !== undefined) {
    if (outcome.synced) return { tone: 'good', text: '操作成功，已通知游戏同步位置。' };
    return {
      tone: 'warn',
      text: outcome.sync_error
        ? `本地位置已更新，但未能通知游戏同步服务端（${outcome.sync_error}）。`
        : '本地位置已更新，但未能通知游戏同步服务端。',
    };
  }
  const base = describeStatus(outcome.status);
  return outcome.error ? { ...base, text: `${base.text}（${outcome.error}）` } : base;
}
