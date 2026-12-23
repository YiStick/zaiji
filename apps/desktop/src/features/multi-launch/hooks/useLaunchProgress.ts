/** @file 管理启动队列真实完成数量和当前执行阶段。 */
import { useState } from 'react';
import type { LaunchProgressValue } from '../components/LaunchProgress';

/** 管理启动进度，最后一步只在最终排列成功后完成。
 * @returns 当前进度及开始、更新、结束操作。
 */
export function useLaunchProgress() {
  /** 未启动队列时不挂载原生进度弹框。 */
  const [progress, setProgress] = useState<LaunchProgressValue | null>(null);
  /** 创建窗口队列进度。
   * @param total 计划处理的窗口数。
   * @returns 无返回值。
   */
  function begin(total: number) {
    setProgress({
      total,
      created: 0,
      ready: 0,
      current: 0,
      title: '',
      stage: '准备启动',
      layoutDone: false,
    });
  }
  /** 更新真实阶段或窗口完成数量。
   * @param change 本次进度变化。
   * @returns 无返回值。
   */
  function update(change: Partial<LaunchProgressValue>) {
    setProgress((previous) => (previous ? { ...previous, ...change } : previous));
  }
  /** 结束进度弹框；最终结果由右上角提示和页面错误分别展示。
   * @returns 无返回值。
   */
  function finish() {
    setProgress(null);
  }
  return { progress, begin, update, finish };
}
