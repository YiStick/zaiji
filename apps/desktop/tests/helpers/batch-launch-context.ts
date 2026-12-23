/** @file 为批量启动行为与耗时回归提供隔离配置和反馈通道。 */
import { vi } from 'vitest';
import { parseLaunchExperiments } from '../../src/features/multi-launch/model/launch-experiments';
import type { LaunchOptions } from '../../src/features/multi-launch/hooks/useLaunchActions';

/** 创建三窗口启动环境，不访问桌面或真实游戏。
 * @returns 可独立修改的配置、进度回调与取消标记。
 */
export function batchLaunchContext() {
  /** 配置、保护集合、计时和界面替身每次重新创建，避免跨用例污染。 */
  const options: LaunchOptions = {
    experiments: parseLaunchExperiments({
      nativePipeline: false,
      nativeCreation: false,
      staggerMs: 0,
    }),
    saved: {
      root: 'game',
      profiles: ['first', 'second', 'third'].map((id) => ({
        id,
        title: id,
        selected: true,
        width: 640,
        height: 360,
        x: 0,
        y: 0,
      })),
    },
    highDpi: true,
    sized: { current: {} },
    initializing: { current: new Set() },
    accounts: [],
    setBusy: vi.fn(),
    setError: vi.fn(),
    setMessage: vi.fn(),
    setStates: vi.fn(),
    onWindowReady: vi.fn().mockResolvedValue(true),
  };
  const progress = { progress: null, begin: vi.fn(), update: vi.fn(), finish: vi.fn() };
  const cancelled = { current: false };
  return { options, progress, cancelled };
}
