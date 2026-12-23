/** @file 严格提取启动诊断白名单，损坏单独标记，不将物理启动成功改成失败。 */
import { parseStartupVerification, type StartupVerification } from './startup-verification';

/** 诊断不含身份、绝对坐标或未知字符串。 */
export interface StartupDiagnostics {
  /** 本轮尺寸和提前位置分别确认，旧协议缺失时不补造。 */ verification?: StartupVerification;
  /** 提前定位和末尾贴边的提交、观察及等待细分，缺失不伪造。 */ placement?: MovementTiming;
  clamp?: MovementTiming;
  /** 历史缺失和损坏都不伪造成零负载。 */ status: 'valid' | 'missing' | 'invalid';
  /** 只保留已知的进程CPU/I/O和采样成本。 */ resources?: Record<string, number | boolean | null>;
  /** 只保留检查数、唤醒数及订阅状态。 */ observation?: Record<string, number | boolean | null>;
  /** 四阶段相对初始位置的像素变化，缺失采样为空。 */ trace?: Record<
    string,
    [number, number] | null
  >;
}
/** 移窗阶段独立计时和偏移，不保留配置标识。 */
export interface MovementTiming {
  /** 系统提交、真实边界读取、观察等待及图钉队列投递毫秒。 */ submit_ms: number;
  observe_ms: number;
  wait_ms: number;
  caption_ms: number;
  /** 请求和采样次数；offsets为移动前位置相对目标的偏差。 */ requests: number;
  samples: number;
  /** 墙钟时间可能与尺寸确认重叠，不能加到resize_ms上。 */ elapsed_ms?: number;
  overlapped?: boolean;
  offsets: [number, number][];
}
/** 验证普通记录。@param value 未知字段。@returns 字段容器，否则抛错。 */
function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new Error('诊断结构无效');
  return value as Record<string, unknown>;
}
/** 验证有限数。@param value 未知字段。@returns 非负有限数。 */
function number(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
    throw new Error('诊断数值无效');
  return value;
}
/** 验证计数。@param value 未知字段。@returns 安全整数。 */
function count(value: unknown): number {
  /** parsed必须保留整数精度，不能将字符串转换成计数。 */
  const parsed = number(value);
  if (!Number.isSafeInteger(parsed)) throw new Error('诊断计数无效');
  return parsed;
}
/** 验证开关。@param value 未知字段。@returns 布尔事实。 */
function boolean(value: unknown): boolean {
  if (typeof value !== 'boolean') throw new Error('诊断开关无效');
  return value;
}
/** 验证相对像素。@param value 未知坐标。@returns 两个安全整数。 */
function pair(value: unknown): [number, number] {
  if (!Array.isArray(value) || value.length !== 2 || !value.every(Number.isSafeInteger))
    throw new Error('诊断位移无效');
  return [Number(value[0]), Number(value[1])];
}
/** 提取可选诊断。@param item 已验证业务结果的字段容器。@returns 独立诊断状态。 */
export function parseStartupDiagnostics(item: Record<string, unknown>): StartupDiagnostics {
  if (
    item.resources === undefined &&
    item.observation === undefined &&
    item.position_trace === undefined
  )
    return { status: 'missing' };
  try {
    /** raw/observed/trace分别是资源、建窗观察及相对位移，未知字段全部丢弃。 */
    const raw = record(item.resources);
    const observed = record(item.observation);
    const trace = item.position_trace === null ? null : record(item.position_trace);
    const enabled = boolean(raw.enabled);
    const available = boolean(raw.available);
    const resources: Record<string, number | boolean | null> = {
      enabled,
      available,
      sampling_ms: number(raw.sampling_ms),
    };
    for (const key of ['cpu_ms', 'read_bytes', 'write_bytes', 'other_bytes']) {
      resources[key] =
        raw[key] === null ? null : key === 'cpu_ms' ? number(raw[key]) : count(raw[key]);
      if (available !== (resources[key] !== null)) throw new Error('资源可用状态矛盾');
    }
    if (!enabled && available) throw new Error('资源开关矛盾');
    return {
      status: 'valid',
      verification: parseStartupVerification(item.position_trace),
      placement: trace ? parseMovementTiming(trace.placement) : undefined,
      clamp: trace ? parseMovementTiming(trace.clamp) : undefined,
      resources,
      observation: {
        checks: count(observed.checks),
        event_wakes: count(observed.event_wakes),
        timer_wakes: count(observed.timer_wakes),
        subscribed: boolean(observed.subscribed),
        ...(observed.interval_ms === undefined
          ? {}
          : {
              interval_ms: count(observed.interval_ms),
              query_ms: number(observed.query_ms),
              other_wakes: count(observed.other_wakes),
              wait_failures: count(observed.wait_failures),
              found_after_timer: boolean(observed.found_after_timer),
              main_events: count(observed.main_events),
              last_event_age_ms:
                observed.last_event_age_ms === null ? null : count(observed.last_event_age_ms),
              max_event_delivery_ms:
                observed.max_event_delivery_ms === null
                  ? null
                  : count(observed.max_event_delivery_ms),
            }),
      },
      trace: trace
        ? Object.fromEntries(
            ['before', 'after_placement', 'after_confirmation', 'after_clamp'].map((key) => [
              key,
              trace[key] === null ? null : pair(trace[key]),
            ]),
          )
        : undefined,
    };
  } catch {
    return { status: 'invalid' };
  }
}
/** 提取移窗诊断。@param value 未知嵌套结果。@returns 白名单数值，损坏时不抛业务失败。 */
export function parseMovementTiming(value: unknown): MovementTiming | undefined {
  try {
    /** item只允许已知数值和最多五十组相对位移。 */
    const item = record(value);
    if (!Array.isArray(item.offsets) || item.offsets.length > 50) return undefined;
    return {
      ...(item.elapsed_ms === undefined
        ? {}
        : { elapsed_ms: number(item.elapsed_ms), overlapped: boolean(item.overlapped) }),
      submit_ms: number(item.submit_ms),
      observe_ms: number(item.observe_ms),
      wait_ms: number(item.wait_ms),
      caption_ms: number(item.caption_ms),
      requests: count(item.requests),
      samples: count(item.samples),
      offsets: item.offsets.map(pair),
    };
  } catch {
    return undefined;
  }
}
