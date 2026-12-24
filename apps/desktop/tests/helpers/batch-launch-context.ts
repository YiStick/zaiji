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

/**
 * 在测试中显式固定逻辑核心数，避免批量初始化并发上限随宿主机 CPU 核数波动。
 * @param cores 模拟的逻辑核心数。
 * @returns 还原 navigator.hardwareConcurrency 的清理函数。
 */
export function stubHardwareConcurrency(cores: number): () => void {
  const previous = Object.getOwnPropertyDescriptor(navigator, 'hardwareConcurrency');
  Object.defineProperty(navigator, 'hardwareConcurrency', { configurable: true, value: cores });
  return () => {
    if (previous) Object.defineProperty(navigator, 'hardwareConcurrency', previous);
    else Reflect.deleteProperty(navigator, 'hardwareConcurrency');
  };
}

/**
 * 提取启动命令序列，过滤掉并行网络诊断探测命令。
 * @param calls bridge.invoke 记录的调用参数列表。
 * @returns 仅包含启动与窗口初始化流程的命令名数组。
 */
export function filterLaunchCommands(calls: readonly unknown[][]): string[] {
  return calls
    .map(([command]) => String(command))
    .filter((command) => command !== 'probe_netease_network');
}

/**
 * 提取指定命令调用的实例编号序列。
 * @param calls bridge.invoke 记录的调用参数列表。
 * @param target 目标原生命令名。
 * @returns 对应调用参数中的实例 id 列表。
 */
export function invokedIds(calls: readonly unknown[][], target: string): string[] {
  return calls
    .filter(([command]) => command === target)
    .map(([, args]) => String((args as { id?: string } | undefined)?.id ?? ''));
}
