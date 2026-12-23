/** @file 校验并提取原生尺寸诊断，只允许时间、计数和像素尺寸进入本机计时记录。 */
/** 一次尺寸请求以及等待后读取的真实客户区。 */
export interface NativeResizeStep {
  /** 请求外框及实际客户区的物理宽高。 */
  requested_width: number;
  requested_height: number;
  client_width: number;
  client_height: number;
  /** 本次设置、合成同步及响应观察的相对耗时，单位毫秒。 */
  set_pos_ms: number;
  flush_ms: number;
  observed_at_ms: number;
}
/** 成功尺寸操作的阶段时长，不包含身份、路径或窗口标题。 */
export interface NativeResizeTiming {
  /** 完整原生操作、尺寸收敛及末尾贴边移动的毫秒数。 */
  operation_ms: number;
  settle_ms: number;
  position_ms: number;
  /** 几何读取、系统设置与合成同步的累计毫秒数。 */
  read_ms: number;
  set_pos_ms: number;
  dwm_flush_ms: number;
  /** 重试与稳定确认的实际等待毫秒数。 */ retry_wait_ms: number;
  confirm_wait_ms: number;
  /** 请求、读取、稳定复测及合成失败次数。 */ requests: number;
  reads: number;
  confirm_samples: number;
  flush_failures: number;
  /** 新策略的异步提交、同步回退与事件唤醒数；旧版记录缺失时保持未知。 */
  async_requests?: number;
  sync_fallbacks?: number;
  event_wakes?: number;
  /** 首次读取的客户区宽高。 */ initial_width: number;
  initial_height: number;
  /** 有界请求序列，仅包含数值。 */ steps: NativeResizeStep[];
}

/** 原生协议中必须存在的毫秒字段。 */
const durationKeys = [
  'operation_ms',
  'settle_ms',
  'position_ms',
  'read_ms',
  'set_pos_ms',
  'dwm_flush_ms',
  'retry_wait_ms',
  'confirm_wait_ms',
] as const;
/** 原生协议中的计数字段。 */
const countKeys = ['requests', 'reads', 'confirm_samples', 'flush_failures'] as const;
/** 新旧诊断兼容字段，仅在原生提供时保存，不把缺失伪造成零。 */
const optionalCountKeys = ['async_requests', 'sync_fallbacks', 'event_wakes'] as const;
/** 步骤协议中需要整数校验的像素字段。 */
const pixelKeys = ['requested_width', 'requested_height', 'client_width', 'client_height'] as const;

/** 判断非数组对象。@param value 原生不确定值。@returns 可读取字段的对象。 */
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
/** 判断有限非负数。@param value 原生数值候选。@returns 是否可用于计时。 */
function duration(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}
/** 限制像素尺寸范围。@param value 原生尺寸候选。@returns 是否为合理的非负整数。 */
function pixel(value: unknown): value is number {
  return duration(value) && Number.isInteger(value) && value <= 65535;
}

/** 提取一个步骤，舍弃协议以外字段。@param value 原生步骤。@returns 合法步骤或空值。 */
function step(value: unknown): NativeResizeStep | undefined {
  if (
    !record(value) ||
    !pixelKeys.every((key) => pixel(value[key])) ||
    !['set_pos_ms', 'flush_ms', 'observed_at_ms'].every((key) => duration(value[key]))
  )
    return undefined;
  return {
    requested_width: Number(value.requested_width),
    requested_height: Number(value.requested_height),
    client_width: Number(value.client_width),
    client_height: Number(value.client_height),
    set_pos_ms: Number(value.set_pos_ms),
    flush_ms: Number(value.flush_ms),
    observed_at_ms: Number(value.observed_at_ms),
  };
}

/** 校验诊断数据；诊断缺失或损坏不影响已完成的窗口操作。
 * @param value 原生命令返回的未知诊断字段。
 * @returns 只包含允许数值字段的快照，非法数据返回空值。
 */
export function parseNativeResizeTiming(value: unknown): NativeResizeTiming | undefined {
  if (
    !record(value) ||
    !durationKeys.every((key) => duration(value[key])) ||
    !countKeys.every((key) => duration(value[key]) && Number.isInteger(value[key])) ||
    !pixel(value.initial_width) ||
    !pixel(value.initial_height) ||
    !Array.isArray(value.steps) ||
    value.steps.length > 30
  )
    return undefined;
  /** requests、reads、confirmations、failures 是经过整数校验的计数。 */
  const requests = Number(value.requests),
    reads = Number(value.reads);
  const confirmations = Number(value.confirm_samples),
    failures = Number(value.flush_failures);
  if (
    requests > 30 ||
    reads > 1024 ||
    confirmations > 93 ||
    failures > requests ||
    value.steps.length !== requests
  )
    return undefined;
  /** extra 重新提取新策略允许的计数，不保留原生命令的未知字段。 */
  const extra: Partial<Pick<NativeResizeTiming, (typeof optionalCountKeys)[number]>> = {};
  for (const key of optionalCountKeys) {
    if (value[key] === undefined) continue;
    if (!duration(value[key]) || !Number.isInteger(value[key]) || value[key] > 1024)
      return undefined;
    extra[key] = value[key];
  }
  if ((extra.async_requests ?? 0) + (extra.sync_fallbacks ?? 0) > requests) return undefined;
  /** entries 只按未知数据处理；steps 为重新复制的有界安全序列。 */
  const entries: unknown[] = value.steps;
  const steps: NativeResizeStep[] = [];
  for (const entry of entries) {
    const parsed = step(entry);
    if (!parsed) return undefined;
    steps.push(parsed);
  }
  return {
    ...extra,
    operation_ms: Number(value.operation_ms),
    settle_ms: Number(value.settle_ms),
    position_ms: Number(value.position_ms),
    read_ms: Number(value.read_ms),
    set_pos_ms: Number(value.set_pos_ms),
    dwm_flush_ms: Number(value.dwm_flush_ms),
    retry_wait_ms: Number(value.retry_wait_ms),
    confirm_wait_ms: Number(value.confirm_wait_ms),
    requests,
    reads,
    confirm_samples: confirmations,
    flush_failures: failures,
    initial_width: value.initial_width,
    initial_height: value.initial_height,
    steps,
  };
}
