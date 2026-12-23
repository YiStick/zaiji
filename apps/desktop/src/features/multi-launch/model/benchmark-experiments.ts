/** @file 按实际发布修订补齐历史实验条件，避免默认值变化使新旧数据混组。 */
import { parseLaunchExperiments } from './launch-experiments.ts';

/** 只接受已知修订，未知数据独立归到历史组。
 * @param revision 日志声明的算法修订。@param value 未知实验配置。@returns 白名单配置或null。
 */
export function benchmarkExperiments(revision: unknown, value: unknown) {
  if (typeof revision !== 'string') return null;
  if (
    ![
      'startup-native-pipeline-v3',
      'startup-native-layout-v4',
      'startup-fixed-layout-v5',
      'startup-overlapped-placement-v6',
      'startup-native-creation-v7',
      'startup-confirmation-v8',
    ].includes(revision)
  )
    return null;
  /** experiments经边界验证，v6以前没有重叠定位与100ms观察，v5以前没有批量异步位置及负载采样。 */
  const experiments = parseLaunchExperiments(value);
  const current = [
    'startup-overlapped-placement-v6',
    'startup-native-creation-v7',
    'startup-confirmation-v8',
  ].includes(revision);
  const batched = current || revision === 'startup-fixed-layout-v5';
  return {
    ...experiments,
    nativeCreation: ['startup-native-creation-v7', 'startup-confirmation-v8'].includes(revision)
      ? experiments.nativeCreation
      : false,
    confirmationMs: revision === 'startup-confirmation-v8' ? experiments.confirmationMs : 750,
    overlapPlacement: current ? experiments.overlapPlacement : false,
    discoveryIntervalMs: current ? experiments.discoveryIntervalMs : 500,
    asynchronousMovement: batched ? experiments.asynchronousMovement : false,
    loadSampling: batched ? experiments.loadSampling : false,
    nativeLayout: revision === 'startup-native-pipeline-v3' ? false : experiments.nativeLayout,
  };
}
