/** @file 校验原生批量创建的完整或部分结果，未知值不能冒充进程已经登记。 */
import { parseCreationPhases, type LaunchPhases } from './creation-phases';
/** 原生创建数值诊断，不包含实例、账号、PID或路径。 */
export interface CreationTiming {
  /** 已登记新进程的分阶段计时，旧记录缺失时保持未知。 */ launchPhases?: LaunchPhases[];
  /** 原生工作线程排队、连续创建操作及JS往返毫秒。 */ worker_queue_ms: number;
  operation_ms: number;
  roundtrip_ms?: number;
}
/** 一条即时关联结果，pid只能用于当前窗口管理，不写性能历史。 */
interface CreatedEntry {
  /** 输入顺序从一开始，created区分新进程与跳过的运行项。 */ slot: number;
  pid: number;
  created: boolean;
}
/** 外部未知字段必须是普通记录。@param value 桥接值。@returns 字段容器，否则抛错。 */
function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new Error('批量创建协议无效。');
  return value as Record<string, unknown>;
}
/** 验证毫秒。@param value 未知计时。@returns 有限非负数。 */
function ms(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
    throw new Error('批量创建计时无效。');
  return value;
}
/** 校验前缀结果、取消及失败归属。@param value 未知原生结果。@param count 本轮配置数。@returns 安全结果。 */
export function parseNativeCreation(value: unknown, count: number) {
  /** item保持unknown字段，结果必须覆盖全部请求或明确说明停止原因。 */
  const item = record(value);
  if (
    !Array.isArray(item.entries) ||
    item.entries.length > count ||
    typeof item.cancelled !== 'boolean'
  )
    throw new Error('批量创建数量无效。');
  const entries: CreatedEntry[] = item.entries.map((raw: unknown, index) => {
    const row = record(raw);
    if (
      row.slot !== index + 1 ||
      !Number.isSafeInteger(row.pid) ||
      Number(row.pid) < 1 ||
      Number(row.pid) > 0xffffffff ||
      typeof row.created !== 'boolean'
    )
      throw new Error('批量创建进程结果无效。');
    return { slot: index + 1, pid: Number(row.pid), created: row.created };
  });
  /** failure只能指向尚未成功的下一条，禁止重复或陌生下标吞掉已创建进程。 */
  const failed = item.failure === null ? null : record(item.failure);
  /** 旧版桥接结果无更新字段，现代结果只接受布尔值。 */
  const restartRequired = item.restart_required === true;
  if (item.restart_required !== undefined && typeof item.restart_required !== 'boolean')
    throw new Error('批量更新结果无效。');
  if (
    failed &&
    (failed.slot !== entries.length + 1 ||
      entries.length >= count ||
      typeof failed.error !== 'string' ||
      !failed.error.trim() ||
      failed.error.length > 10000)
  )
    throw new Error('批量创建错误归属无效。');
  if (
    (restartRequired &&
      (item.cancelled ||
        failed ||
        entries.length >= count ||
        entries.some((entry) => entry.created))) ||
    (item.cancelled && failed) ||
    (!restartRequired && !item.cancelled && !failed && entries.length !== count)
  )
    throw new Error('批量创建状态不完整。');
  return {
    entries,
    failure: failed ? { slot: Number(failed.slot), error: String(failed.error) } : null,
    cancelled: item.cancelled,
    restartRequired,
    timing: {
      worker_queue_ms: ms(item.worker_queue_ms),
      operation_ms: ms(item.operation_ms),
      launchPhases: parseCreationPhases(
        item.launch_phases,
        entries.filter((entry) => entry.created).map((entry) => entry.slot),
      ),
    },
  };
}
