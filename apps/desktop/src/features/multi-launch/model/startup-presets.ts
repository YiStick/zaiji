/** @file 启动对照预设每次从正常默认值出发，只改变一个实验机制。 */
import { parseLaunchExperiments } from './launch-experiments.ts';

/** 显示给测试人员的有限预设，切换不启动或关闭任何游戏。 */
export const startupPresets = [
  { key: 'default', label: '标准启动', settings: {} },
  { key: 'confirmation-600ms', label: '600ms尺寸确认对照', settings: { confirmationMs: 600 } },
  { key: 'legacy-creation', label: '逐窗创建对照', settings: { nativeCreation: false } },
  { key: 'serial-placement', label: '定位独立等待对照', settings: { overlapPlacement: false } },
  { key: 'discovery-500ms', label: '原观察间隔对照', settings: { discoveryIntervalMs: 500 } },
  { key: 'synchronous-position', label: '同步移窗对照', settings: { asynchronousMovement: false } },
  { key: 'sampling-off', label: '关闭负载采样对照', settings: { loadSampling: false } },
  { key: 'groups-2-100ms', label: '每组两个窗口', settings: { groupSize: 2, staggerMs: 100 } },
  { key: 'prefetch-16mib', label: '资源预读对照', settings: { prefetchMiB: 16 } },
  { key: 'above-normal', label: '提高调度优先级对照', settings: { priority: 'above-normal' } },
] as const;

/** 解析已命名预设，每次重置其他实验。@param key 预设标识。@returns 固定策略，未知名称抛错。 */
export function startupPreset(key: string) {
  /** selected仅允许完整白名单预设，禁止拼接任意存储脚本。 */
  const selected = startupPresets.find((preset) => preset.key === key);
  if (!selected) throw new Error('未知启动对照设置。');
  return parseLaunchExperiments(selected.settings);
}
