/** @file 仅为历史启动协议回归提供显式配置替身；实际客户端已固定标准，不读取这些存储值。 */
import { parseLaunchExperiments } from '../../src/features/multi-launch/model/launch-experiments';
export { parseLaunchExperiments } from '../../src/features/multi-launch/model/launch-experiments';

/** 从测试隔离存储取得历史条件，不能作为客户端生产配置入口。@returns 已验证的模拟策略。 */
export function loadLaunchExperiments() {
  try {
    return parseLaunchExperiments(
      JSON.parse(localStorage.getItem('pinganchong-launch-experiments-v1') ?? 'null'),
    );
  } catch {
    return parseLaunchExperiments(null);
  }
}
