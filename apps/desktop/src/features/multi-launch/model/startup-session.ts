/** @file 一轮启动共用固定版本、布局快照和实验策略，禁止收尾读取另一轮配置。 */
import type { WindowProfile } from './window-types';
import type { StartupPlacement } from './startup-task';
import type { StartupLayoutTiming } from './startup-layout';
import type { LaunchExperiments } from './launch-experiments';

/** 只在本轮内存使用，版本不写入性能历史。 */
export interface StartupLayoutSession {
  /** 固定版本与实验参数，提前定位和最终排列使用同一份。 */ planVersion: string;
  experiments: LaunchExperiments;
  /** 只为本轮可信同屏外框生成目标。 */ startupPlacements: (
    profiles: WindowProfile[],
  ) => Record<string, StartupPlacement>;
  /** 收尾最多执行一次，重复通知复用同一任务。 */ onWindowReady: (
    profiles: WindowProfile[],
  ) => Promise<boolean>;
  /** 只读取本轮诊断，不能沿用上轮结果。 */ readLayoutTiming: () => StartupLayoutTiming | undefined;
}
