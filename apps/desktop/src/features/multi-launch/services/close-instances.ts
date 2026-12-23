/** @file 逐项发送窗口正常或强制关闭命令，汇总成功计数、失败详情并清理启动标题归属。 */
import { invoke } from '@tauri-apps/api/core';
import type { Dispatch, SetStateAction } from 'react';
import { getClientCategoryLogger } from '../../../shared/logging/client-logger';
import type { InstanceStatus } from '../model/window-types';
import { clearLaunchedWindowOwner } from './launched-preset-titles';

/** 关闭窗口操作所需的状态与反馈回调。 */
export interface CloseInstancesContext {
  readonly setStates: Dispatch<SetStateAction<Record<string, InstanceStatus>>>;
  readonly setError: Dispatch<SetStateAction<string>>;
  readonly setBusy: Dispatch<SetStateAction<string>>;
  readonly setMessage: (message: string, persistent?: boolean) => void;
}

/** 单个窗口请求正常关闭，批量操作直接结束已核实关联的进程。
 * @param ids 已关联且仍运行的窗口标识。
 * @param force 是否强制结束进程。
 * @param ctx 状态与反馈更新通道。
 * @returns 关闭请求完成任务。
 */
export async function closeManagedInstances(
  ids: string[],
  force: boolean,
  { setStates, setError, setBusy, setMessage }: CloseInstancesContext,
): Promise<void> {
  if (ids.length === 0) {
    setMessage('当前没有运行中的窗口。');
    return;
  }
  setBusy('close');
  setError('');
  setMessage('');
  let count = 0;
  const failures: string[] = [];
  try {
    for (const id of ids) {
      try {
        await invoke(force ? 'force_close_instance' : 'close_instance', { id });
        if (force) {
          clearLaunchedWindowOwner(id);
          setStates((previous) => ({ ...previous, [id]: { pid: null, running: false } }));
        }
        count += 1;
      } catch (reason) {
        failures.push(String(reason));
      }
    }
    if (count > 0)
      setMessage(force ? `已强制关闭 ${count} 个窗口。` : `已向 ${count} 个窗口发送关闭请求。`);
    else if (failures.length) setMessage('未能关闭窗口，请查看错误详情。');
    if (failures.length) {
      getClientCategoryLogger('multi').warn('批量关闭游戏窗口存在失败项', {
        context: {
          force,
          closed: count,
          failed: failures.length,
          firstError: failures[0],
        },
      });
      setError(`${failures.length} 个窗口关闭失败：${failures[0]}`);
    } else if (count > 0) {
      getClientCategoryLogger('multi').info('批量关闭游戏窗口完成', {
        context: { force, closed: count },
      });
    }
  } finally {
    setBusy('');
  }
}
