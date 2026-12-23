/** @file 按相同策略、场景和目标环境汇总本机启动计时，取消与失败不混入成功耗时。 */
import { benchmarkExperiments } from './benchmark-experiments.ts';

/** 一组可比较记录的汇总；样本不足十次时不能当作稳定性能结论。 */
interface LaunchBenchmarkSummary {
  /** 仅含允许的策略、并发、尺寸和硬件并发提示的分组键。 */ group: string;
  /** 有效尝试、成功、失败和主动取消的样本数量。 */ samples: number;
  completed: number;
  failed: number;
  cancelled: number;
  /** 成功样本的总耗时中位数和 P95；没有成功样本时保持空值。 */ medianMs: number | null;
  p95Ms: number | null;
  /** 成功样本的首窗、全部可见和全部稳定中位数，旧计时缺失时保持空值。 */ firstVisibleMedianMs:
    number | null;
  allVisibleMedianMs: number | null;
  allReadyMedianMs: number | null;
  /** 是否至少有十次成功样本；不会将少量替身数据标记为真实游戏收益。 */ enoughSamples: boolean;
}

/** 内部已经提取的有限记录，不保留账号、窗口标识、路径或未知字段。 */
interface Sample {
  /** 分组键及本轮是否成功、取消。 */ group: string;
  completed: boolean;
  cancelled: boolean;
  /** 总耗时与可选里程碑，单位毫秒。 */ totalMs: number;
  firstVisibleMs?: number;
  allVisibleMs?: number;
  allReadyMs?: number;
}

/** 判断有限非负毫秒。@param value 不确定字段。@returns 是否为允许的测量值。 */
function duration(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/** 提取一条可比较记录。@param value 未信任的本机 JSON。@returns 安全样本，无效时为空。 */
function sample(value: unknown): Sample | null {
  if (typeof value !== 'object' || value === null) return null;
  /** item 是未知记录；计数限制在产品允许的窗口范围。 */
  const item = value as Record<string, unknown>;
  if (
    !duration(item.totalMs) ||
    typeof item.cancelled !== 'boolean' ||
    typeof item.layoutDone !== 'boolean'
  )
    return null;
  for (const key of ['started', 'requested', 'ready', 'visible', 'failures']) {
    if (!Number.isInteger(item[key]) || Number(item[key]) < 0 || Number(item[key]) > 100)
      return null;
  }
  if (
    Number(item.started) < 1 ||
    Number(item.ready) > Number(item.started) ||
    Number(item.visible) > Number(item.started)
  )
    return null;
  /** configuration、environment 仅提取已知分组字段，旧数据使用独立 legacy 分组。 */
  const configuration =
    typeof item.configuration === 'object' && item.configuration !== null
      ? (item.configuration as Record<string, unknown>)
      : {};
  const environment =
    typeof item.environment === 'object' && item.environment !== null
      ? (item.environment as Record<string, unknown>)
      : {};
  const targets = Array.isArray(environment.targets)
    ? environment.targets.flatMap((target: unknown) => {
        if (typeof target !== 'object' || target === null) return [];
        const size = target as Record<string, unknown>;
        if (
          !Number.isInteger(size.width) ||
          !Number.isInteger(size.height) ||
          Number(size.width) < 320 ||
          Number(size.width) > 7680 ||
          Number(size.height) < 200 ||
          Number(size.height) > 4320
        )
          return [];
        return [{ width: Number(size.width), height: Number(size.height) }];
      })
    : [];
  /** 历史修订按当时真实机制归组，禁止把新默认值套入旧日志。 */
  const group = JSON.stringify({
    experiments: benchmarkExperiments(item.revision, item.experiments),
    revision:
      item.revision === 'startup-adaptive-v1' ||
      item.revision === 'startup-initial-size-v2' ||
      item.revision === 'startup-native-pipeline-v3' ||
      item.revision === 'startup-native-layout-v4' ||
      item.revision === 'startup-fixed-layout-v5' ||
      item.revision === 'startup-overlapped-placement-v6' ||
      item.revision === 'startup-native-creation-v7' ||
      item.revision === 'startup-confirmation-v8'
        ? item.revision
        : 'legacy',
    profile: configuration.profile === 'adaptive' ? 'adaptive' : 'baseline',
    asynchronous: configuration.asynchronous === true,
    concurrency: Number.isInteger(configuration.concurrency) ? configuration.concurrency : 0,
    scenario:
      typeof configuration.scenario === 'string' &&
      ['first-preparation', 'cold', 'warm'].includes(configuration.scenario)
        ? configuration.scenario
        : 'unclassified',
    started: item.started,
    requested: item.requested,
    logicalCores: Number.isInteger(environment.logicalCores) ? environment.logicalCores : 0,
    highDpi: typeof environment.highDpi === 'boolean' ? environment.highDpi : null,
    targets,
  });
  return {
    group,
    totalMs: item.totalMs,
    cancelled: item.cancelled,
    completed:
      item.failures === 0 && item.ready === item.started && item.layoutDone && !item.cancelled,
    firstVisibleMs: duration(item.firstVisibleMs) ? item.firstVisibleMs : undefined,
    allVisibleMs: duration(item.allVisibleMs) ? item.allVisibleMs : undefined,
    allReadyMs: duration(item.allReadyMs) ? item.allReadyMs : undefined,
  };
}

/** 计算中位数或最近秩 P95。@param values 同组成功样本。@param p95 是否取 P95。@returns 数值或空值。 */
function statistic(values: number[], p95 = false): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((first, second) => first - second);
  if (p95) return sorted[Math.ceil(sorted.length * 0.95) - 1];
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle];
  return (sorted[middle - 1] + sorted[middle]) / 2;
}

/** 汇总同组样本，保留失败率的分母与不足样本标记。
 * @param value 导出的本机计时数组，不接受其他结构。
 * @returns 各组安全统计，不回传任何原始未知字段。
 */
export function summarizeLaunchTimings(value: unknown): LaunchBenchmarkSummary[] {
  if (!Array.isArray(value)) throw new Error('启动计时必须是数组。');
  const groups = new Map<string, Sample[]>();
  for (const entry of value) {
    const parsed = sample(entry);
    if (!parsed) continue;
    const group = groups.get(parsed.group);
    if (group) group.push(parsed);
    else groups.set(parsed.group, [parsed]);
  }
  return Array.from(groups, ([group, samples]) => {
    const completed = samples.filter((item) => item.completed);
    const cancelled = samples.filter((item) => item.cancelled).length;
    /** milestones 只汇总已成功且具有相应测量字段的记录。 */
    function milestones(key: 'firstVisibleMs' | 'allVisibleMs' | 'allReadyMs') {
      return statistic(completed.flatMap((item) => (item[key] === undefined ? [] : [item[key]])));
    }
    return {
      group,
      samples: samples.length,
      completed: completed.length,
      cancelled,
      failed: samples.length - completed.length - cancelled,
      medianMs: statistic(completed.map((item) => item.totalMs)),
      p95Ms: statistic(
        completed.map((item) => item.totalMs),
        true,
      ),
      firstVisibleMedianMs: milestones('firstVisibleMs'),
      allVisibleMedianMs: milestones('allVisibleMs'),
      allReadyMedianMs: milestones('allReadyMs'),
      enoughSamples: completed.length >= 10,
    };
  });
}
