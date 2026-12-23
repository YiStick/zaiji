/** @file 启动时并行探测网易接口连通性，结果只用于计时诊断，失败或网页预览环境下静默缺省。 */
import { invoke } from '@tauri-apps/api/core';
import type { NetworkProbe } from '../model/network-probe';
import { parseNetworkProbe } from '../model/network-probe';

/** 调用原生探测，约 3 秒内返回；不阻塞启动流程，任何异常都不向上抛出。
 * @returns 校验后的探测汇总；无原生环境、调用失败或数据损坏时缺省。
 */
export async function probeLaunchNetwork(): Promise<NetworkProbe | undefined> {
  try {
    return parseNetworkProbe(await invoke<unknown>('probe_netease_network'));
  } catch {
    return undefined;
  }
}
