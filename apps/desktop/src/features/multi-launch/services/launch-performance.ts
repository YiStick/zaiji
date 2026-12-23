/** @file 固定标准启动快照与并发门；历史策略枚举仅供隔离回归和计时类型兼容。 */

/** 一次启动固定使用的策略，避免中途改配置使对照数据混杂。 */
export interface LaunchPerformance {
  /** 仅切换尺寸策略基线或自适应观察，主窗口事件发现始终启用。 */ profile: 'baseline' | 'adaptive';
  /** 是否首选异步尺寸提交，以及最多同时初始化的窗口数。 */ asynchronous: boolean;
  concurrency: number;
  /** 测试人员标注的准备场景，未知时保留未分类。 */ scenario:
    'unclassified' | 'first-preparation' | 'cold' | 'warm';
}

/** 标准初始化并发上限八个，逻辑核心数仅用于保守初值。 */
const maxConcurrency = 8;

/** 固定标准初始化策略；旧测试存储不再改变算法、并发或场景。
 * @returns 本次启动独立的策略副本。
 */
export function loadLaunchPerformance(): LaunchPerformance {
  /** cores为浏览器报告的逻辑核心数；并发上限八个，缺少硬件提示时采用保守值。 */
  const cores = navigator.hardwareConcurrency;
  return {
    profile: 'adaptive',
    asynchronous: true,
    concurrency: Math.min(maxConcurrency, Math.max(2, Math.floor((cores || 8) / 2))),
    scenario: 'unclassified',
  };
}

/** 创建只限制尺寸初始化的并发门；各窗口出现等待仍同时开始，避免计时被排队掩盖。
 * @param limit 已验证的最大并发数。
 * @returns 执行任务的函数，成功、失败都释放槽位。
 */
export function createInitializationGate(limit: number) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('初始化并发数无效。');
  /** active 是占用数，queue 保留后续任务的唤醒函数，释放时直接移交槽位。 */
  let active = 0;
  const queue: Array<() => void> = [];
  /** 执行受限任务。@param action 要等待的尺寸操作。@returns 原操作结果或原错误。 */
  return async function run<T>(action: () => Promise<T>): Promise<T> {
    if (active >= limit) await new Promise<void>((resolve) => queue.push(resolve));
    else active += 1;
    try {
      return await action();
    } finally {
      const next = queue.shift();
      if (next) next();
      else active -= 1;
    }
  };
}
