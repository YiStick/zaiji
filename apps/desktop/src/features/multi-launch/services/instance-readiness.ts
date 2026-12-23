/** @file 一次获取托管实例的进程、主窗口与几何快照，校验未知返回值后才参与排列。 */
import { invoke } from '@tauri-apps/api/core';
import type { Geometry } from '../model/layout-types';
import { isWindowGeometry } from '../model/window-frames';
import type { InstanceStatus } from '../model/window-types';

/** 同一原生查询中核实的状态与可选几何；主窗口出现不代表已经登录。 */
export interface InstanceReadiness {
  /** 配置标识及进程状态，查询失败不会伪装为停止。 */ id: string;
  status: InstanceStatus;
  /** 是否找到主窗口，geometry 为同一主窗口的实时尺寸和位置。 */ ready: boolean;
  geometry: Geometry | null;
}

/** 校验单个实例快照，未知字段只在验证后进入业务类型。
 * @param value 原生命令的未知条目。
 * @returns 是否包含相互一致的身份、运行、窗口与几何字段。
 */
function isReadiness(value: unknown): value is InstanceReadiness {
  if (typeof value !== 'object' || value === null) return false;
  /** item、status 分别为待校验的条目及进程状态，不通过断言跳过字段检查。 */
  const item = value as Record<string, unknown>;
  if (typeof item.id !== 'string' || typeof item.ready !== 'boolean') return false;
  if (typeof item.status !== 'object' || item.status === null) return false;
  const status = item.status as Record<string, unknown>;
  if (typeof status.running !== 'boolean') return false;
  if (status.recovered !== undefined && typeof status.recovered !== 'boolean') return false;
  if (status.pid !== null && (!Number.isSafeInteger(status.pid) || Number(status.pid) < 1))
    return false;
  if (status.running !== (status.pid !== null)) return false;
  if (item.ready && !status.running) return false;
  if (item.geometry === null) return !item.ready;
  return item.ready && isWindowGeometry(item.geometry) && item.geometry.id === item.id;
}

/** 批量查询并确认返回项完整、唯一且顺序与输入一致。
 * @param ids 按配置顺序排列的实例标识。
 * @returns 经运行时校验的实例快照，损坏或缺项时抛错。
 */
export async function queryInstanceReadiness(ids: string[]): Promise<InstanceReadiness[]> {
  /** result 只允许通过整个批次校验后使用，禁止把缺项解释成窗口未运行。 */
  const result: unknown = await invoke('list_instance_readiness', { ids });
  if (!Array.isArray(result) || result.length !== ids.length || !result.every(isReadiness))
    throw new Error('批量窗口状态无效。');
  if (result.some((item, index) => item.id !== ids[index]) || new Set(ids).size !== ids.length)
    throw new Error('批量窗口状态与请求不一致。');
  return result;
}
