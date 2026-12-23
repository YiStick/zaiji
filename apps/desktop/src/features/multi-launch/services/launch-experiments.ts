/** @file 正式启动只使用标准策略；历史实验解析保留给计时报告，不再读取实验存储键。 */
import { parseLaunchExperiments, type LaunchExperiments } from '../model/launch-experiments';
export { parseLaunchExperiments } from '../model/launch-experiments';
export type { LaunchExperiments } from '../model/launch-experiments';

/** 返回独立标准快照，旧测试包保存的600ms、同步移窗或其他实验不再生效。@returns 标准启动配置。 */
export function loadLaunchExperiments(): LaunchExperiments {
  return parseLaunchExperiments(null);
}
