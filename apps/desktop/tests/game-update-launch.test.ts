/** @file 回放首窗更新完成后的批量启动回执，确认只提示重开，不操作真实游戏。 */
import { afterEach, expect, it, vi } from 'vitest';
import { gameUpdatedMessage } from '../src/features/multi-launch/model/game-update';
import { parseLaunchExperiments } from '../src/features/multi-launch/model/launch-experiments';
import { parseNativeCreation } from '../src/features/multi-launch/model/native-creation';
import { launchBatch } from '../src/features/multi-launch/services/batch-launch';
import { batchLaunchContext } from './helpers/batch-launch-context';

/** 使用 IPC 替身承接全部启动和窗口操作。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
/** 启动命令序列不含并行的网络诊断探测，探测另由专项测试验证。 */
function launchCommands(): string[] {
  return bridge.invoke.mock.calls
    .map(([command]) => String(command))
    .filter((command) => command !== 'probe_netease_network');
}

/** 原生已确认完成更新且退出首窗，未登记后续新建项。 */
const updated = {
  entries: [],
  failure: null,
  cancelled: false,
  restart_required: true,
  worker_queue_ms: 1,
  operation_ms: 20,
};

afterEach(() => {
  bridge.invoke.mockReset();
  localStorage.clear();
});

it('原生批次确认更新后提示重开，跳过窗口初始化和排列', async () => {
  const { options, progress, cancelled } = batchLaunchContext();
  options.experiments = parseLaunchExperiments(null);
  bridge.invoke.mockImplementation(async (command: string) =>
    command === 'create_batch_instances' ? updated : true,
  );
  await launchBatch(options, progress, cancelled);
  expect(launchCommands()).toEqual([
    'begin_launch_batch',
    'create_batch_instances',
    'end_launch_batch',
  ]);
  expect(options.sized.current).toEqual({});
  expect(options.onWindowReady).not.toHaveBeenCalled();
  expect(options.setMessage).toHaveBeenLastCalledWith(gameUpdatedMessage, true);
});

it('逐窗创建收到首窗重开回执时不创建后续进程', async () => {
  const { options, progress, cancelled } = batchLaunchContext();
  bridge.invoke.mockImplementation(async (command: string) => {
    if (command === 'instance_status') return { running: false };
    if (command === 'launch_instance') return { restartRequired: true };
    return true;
  });
  await launchBatch(options, progress, cancelled);
  expect(launchCommands()).toEqual([
    'instance_status',
    'begin_launch_batch',
    'launch_instance',
    'end_launch_batch',
  ]);
  expect(options.setMessage).toHaveBeenLastCalledWith(gameUpdatedMessage, true);
  expect(options.onWindowReady).not.toHaveBeenCalled();
});

it('拒绝宣告首窗已更新关闭却把它计入新启动窗口的回执', () => {
  expect(() =>
    parseNativeCreation({ ...updated, entries: [{ slot: 1, pid: 101, created: true }] }, 3),
  ).toThrow();
});
