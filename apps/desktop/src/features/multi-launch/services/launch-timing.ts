/** @file 保存本机最近启动各阶段与逐窗耗时，只记录数量和时间，不保存账号或路径。 */
import { getClientCategoryLogger } from '../../../shared/logging/client-logger';
import type { StartupDiagnostics } from '../model/startup-diagnostics';
import type { CreationTiming } from '../model/native-creation';
import type { NativeResizeTiming } from '../model/resize-timing';
import type { LaunchPerformance } from './launch-performance';
import type { StartupTiming } from '../model/startup-task';
import type { LaunchExperiments } from './launch-experiments';
import type { LaunchPreparation } from '../model/launch-preparation';
import type { StartupLayoutTiming } from '../model/startup-layout';
import type { NetworkProbe } from '../model/network-probe';
/** 单个新建窗口的出现等待与尺寸稳定校验，不包含可用于识别账号的信息。 */
export interface WindowLaunchTiming {
  /** 本轮创建顺序，从一开始；不保存实例标识或游戏进程号。 */ slot: number;
  /** 自身主窗口出现等待和原生尺寸确认的耗时，单位毫秒。 */ waitMs: number;
  resizeMs: number;
  /** 主窗口是否出现，以及尺寸是否通过精确稳定校验。 */ visible: boolean;
  ready: boolean;
  /** 本窗等待初始化槽位的耗时，以及相对批次起点的可见、稳定里程碑。 */ queueMs?: number;
  visibleAtMs?: number;
  readyAtMs?: number;
  /** 成功窗口的已校验原生阶段计时，旧版本或缺失诊断时不记录。 */ native?: NativeResizeTiming;
  /** 原生任务独立单调计时，以及是否在确认前安全定位。 */ nativeJob?: StartupTiming;
  placedEarly?: boolean;
  /** 白名单相对位移及进程负载，缺失与损坏明确标记。 */ diagnostics?: StartupDiagnostics;
}
export interface LaunchTiming {
  /** 连续创建数值诊断，不含进程、窗口标识或路径。 */ creationNative?: CreationTiming;
  /** 单位毫秒；有 pipelineMs 时 waitMs、resizeMs 为逐窗最大值，重叠执行不能相加。 */
  createMs: number;
  waitMs: number;
  resizeMs: number;
  layoutMs: number;
  totalMs: number;
  /** 等待与尺寸确认重叠阶段的实际耗时；旧版顺序计时记录没有该字段。 */ pipelineMs?: number;
  /** 仅本轮新建窗口的阶段时长与结果，供定位慢窗和比较运行差异。 */ windowTimings?: WindowLaunchTiming[];
  /** 请求、新建、就绪、失败的窗口数量及是否取消后续启动。 */
  requested: number;
  started: number;
  ready: number;
  failures: number;
  cancelled: boolean;
  /** 已出现主窗口的数量及最终排列结果，不把尺寸失败等同于窗口未出现。 */
  visible: number;
  layoutDone: boolean;
  /** 性能实验采用固定策略与场景分组，不把模拟结果和未知冷暖状态混在一起。 */
  configuration?: LaunchPerformance;
  /** 本轮真实使用的内部实验参数，不含路径或账号。 */ experiments?: LaunchExperiments;
  /** 可选预读实际成本，计入createMs，不抵扣总计时。 */ preparation?: LaunchPreparation;
  /** 本轮启动收尾内部阶段与实际移动/跳过数量。 */ layoutNative?: StartupLayoutTiming;
  /** 对照分组只记录硬件并发提示、DPI 开关和目标像素，不保存机器或实例标识。 */
  environment?: {
    logicalCores: number;
    highDpi: boolean;
    targets: Array<{ width: number; height: number }>;
  };
  /** 本轮启动开始时对网易接口的连通探测，缺省表示未探测或探测失败。 */
  network?: NetworkProbe;
  /** 当前算法修订标识与首窗可见、全部可见、全部稳定的毫秒里程碑。 */
  revision?: string;
  firstVisibleMs?: number;
  allVisibleMs?: number;
  allReadyMs?: number;
}
/** 最多保留一百次或两 MiB 的本机计时，足以分组比较且限制浏览器存储占用。 */
const recordLimit = 100;
const storageByteBudget = 2 * 1024 * 1024;
/** 在条数和字节预算内保存最近测量，供后续按配置分组比较阶段耗时。
 * @param timing 本轮实际计时与数量。
 * @returns 无返回值，存储失败不影响启动结果。
 */
export function saveLaunchTiming(timing: LaunchTiming): void {
  const logger = getClientCategoryLogger('multi');
  const summary = {
    requested: timing.requested,
    started: timing.started,
    visible: timing.visible,
    ready: timing.ready,
    layoutDone: timing.layoutDone,
    failures: timing.failures,
    cancelled: timing.cancelled,
    totalMs: Math.round(timing.totalMs),
  };
  if (timing.failures > 0) logger.warn('批量多开启动存在失败或异常项', { context: summary });
  else if (timing.started > 0) logger.info('批量多开启动完成', { context: summary });
  try {
    /** 旧值仅接受数组结构，并为本轮预留一个位置；异常存储不作为业务错误。 */
    let previous: unknown = [];
    try {
      previous = JSON.parse(localStorage.getItem('pinganchong-launch-timing-v1') ?? '[]');
    } catch {
      /* 损坏的诊断历史不阻止记录本轮真实结果。 */
    }
    const records = Array.isArray(previous) ? previous.slice(-(recordLimit - 1)) : [];
    records.push({ ...timing, capturedAt: new Date().toISOString() });
    /** serialized 是本次允许保存的有限记录，超出字节预算时从最旧项开始丢弃。 */
    let serialized = JSON.stringify(records);
    while (records.length > 1 && new TextEncoder().encode(serialized).length > storageByteBudget) {
      records.shift();
      serialized = JSON.stringify(records);
    }
    localStorage.setItem('pinganchong-launch-timing-v1', serialized);
  } catch {
    /* 计时记录不可用时仍完成本轮启动。 */
  }
}
