/** @file 校验单次原生初始化的结果和阶段时间，区分窗口未出现与尺寸失败。 */
import { parseStartupDiagnostics, type StartupDiagnostics } from './startup-diagnostics';
import { parseNativeResizeTiming, type NativeResizeTiming } from './resize-timing';

/** 一轮启动的固定控制参数，不从异步回调重新读取存储。 */
export interface StartupControls {
  /** 原生回传版本只在本轮核验，不写入计时历史。 */ planVersion?: string;
  /** 采样、位置投递及位置/尺寸共用观察开关。 */ loadSampling?: boolean;
  asynchronousMovement?: boolean;
  overlapPlacement?: boolean;
  /** 原生只接受100或500ms，不能缩短稳定复测。 */ discoveryIntervalMs?: number;
  /** 只接受600/750，缺省沿用750ms标准策略。 */ confirmationMs?: number;
}

/** 同屏预设位置，宽高是经过缓存装饰补齐的可见外框。 */
export interface StartupPlacement {
  /** 目标显示器与相对工作区坐标。 */ monitorId: string;
  x: number;
  y: number;
  /** 用于在原生层判断缓存是否仍准确。 */ width: number;
  height: number;
}

/** 原生命令接收后同一时钟内的阶段毫秒，不能直接当作JS绝对时刻。 */
export interface StartupTiming {
  /** 工作线程排队、窗口等待、许可等待和尺寸确认。 */ worker_queue_ms: number;
  wait_ms: number;
  queue_ms: number;
  resize_ms: number;
  /** 从命令接收到找到主窗口的相对时间，未可见时为空。 */ visible_ms: number | null;
  total_ms: number;
}
/** 完整初始化结果，尺寸失败仍保留窗口可见和耗时信息。 */
interface StartupResult {
  /** 真实可见、尺寸完成以及提前定位是否发生。 */ visible: boolean;
  ready: boolean;
  placed: boolean;
  /** 可观察错误、分阶段计时和可选尺寸诊断。 */ error: string | null;
  timing: StartupTiming;
  native?: NativeResizeTiming;
  /** 可选诊断状态独立于物理就绪。 */ diagnostics?: StartupDiagnostics;
}

/** 校验并提取原生结果，不能把未知返回值当作启动完成。
 * @param value 桌面桥接的未知结果。
 * @param width 当前任务目标宽度。
 * @param height 当前任务目标高度。
 * @returns 只包含允许字段的结果；损坏协议抛出错误。
 */
export function parseStartupResult(value: unknown, width: number, height: number): StartupResult {
  if (typeof value !== 'object' || value === null) throw new Error('启动初始化结果无效。');
  /** item、raw是待验证的结果和原生单调计时。 */
  const item = value as Record<string, unknown>;
  const raw = item.timing;
  if (
    typeof item.visible !== 'boolean' ||
    typeof item.placed !== 'boolean' ||
    (item.error !== null && typeof item.error !== 'string') ||
    typeof raw !== 'object' ||
    raw === null
  )
    throw new Error('启动初始化协议无效。');
  const timing = raw as Record<string, unknown>;
  for (const key of ['worker_queue_ms', 'wait_ms', 'queue_ms', 'resize_ms', 'total_ms']) {
    if (typeof timing[key] !== 'number' || !Number.isFinite(timing[key]) || Number(timing[key]) < 0)
      throw new Error('启动阶段计时无效。');
  }
  if (
    timing.visible_ms !== null &&
    (typeof timing.visible_ms !== 'number' ||
      !Number.isFinite(timing.visible_ms) ||
      timing.visible_ms < 0)
  )
    throw new Error('窗口可见计时无效。');
  if (item.visible !== (timing.visible_ms !== null)) throw new Error('窗口可见状态不一致。');
  if (item.placed && !item.visible) throw new Error('窗口定位状态不一致。');
  if (Number(timing.visible_ms ?? 0) > Number(timing.total_ms))
    throw new Error('窗口可见时刻超过任务结束。');
  /** resized仅接受目标客户区精确一致的成功结果。 */
  const resized = item.resize;
  const ready =
    typeof resized === 'object' &&
    resized !== null &&
    'client_width' in resized &&
    resized.client_width === width &&
    'client_height' in resized &&
    resized.client_height === height;
  if (resized !== null && !ready) throw new Error('窗口尺寸没有精确命中目标。');
  if (ready && (!item.visible || item.error !== null)) throw new Error('窗口初始化状态矛盾。');
  if (!ready && !item.error) throw new Error('初始化未完成且缺少错误信息。');
  return {
    diagnostics: parseStartupDiagnostics(item),
    visible: item.visible,
    ready,
    placed: item.placed,
    error: item.error,
    timing: {
      worker_queue_ms: Number(timing.worker_queue_ms),
      wait_ms: Number(timing.wait_ms),
      queue_ms: Number(timing.queue_ms),
      resize_ms: Number(timing.resize_ms),
      visible_ms: timing.visible_ms === null ? null : Number(timing.visible_ms),
      total_ms: Number(timing.total_ms),
    },
    native:
      ready && 'native_timing' in resized
        ? parseNativeResizeTiming(resized.native_timing)
        : undefined,
  };
}
