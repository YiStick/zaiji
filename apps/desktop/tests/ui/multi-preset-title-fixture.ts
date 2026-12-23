/** @file #10 多开方案跨方案窗口标题归属回归测试夹具与原生桥接桩。 */
import type { LayoutMonitor } from '../../src/features/multi-launch/model/layout-types';
import type { MultiPreset } from '../../src/features/multi-launch/model/preset-types';
import {
  commitPresetsStore,
  writeSharedGameRoot,
} from '../../src/features/multi-launch/services/preset-store';

/** 测试共享的主显示器夹具。 */
export const monitorPrimary: LayoutMonitor = {
  id: '\\\\.\\DISPLAY1',
  primary: true,
  screen_left: 0,
  screen_top: 0,
  screen_width: 1920,
  screen_height: 1080,
  left: 0,
  top: 0,
  width: 1920,
  height: 1040,
};

export const sharedWinId = '11111111-1111-4111-8111-111111111111';
export const independentWinId = '22222222-2222-4222-8222-222222222222';
const defaultLayout = { mode: 'grid' as const, columns: 2, gap: 4, margin: 4 };

/** 写入置顶方案 1 与当前多开页活动方案 2（支持共享或独立窗口 ID）。 */
export function seedTwoPresets(sharedId: boolean): { preset1: MultiPreset; preset2: MultiPreset } {
  const winBase = { width: 960, height: 540, x: 0, y: 0, selected: true };
  const preset1: MultiPreset = {
    id: 'preset-1',
    name: '置顶方案一',
    pinned: true,
    updatedAt: 200,
    monitorId: '',
    layout: defaultLayout,
    profiles: [
      { ...winBase, id: sharedId ? sharedWinId : independentWinId, title: '方案一魂土队长' },
    ],
  };
  const preset2: MultiPreset = {
    id: 'preset-2',
    name: '当前方案二',
    pinned: false,
    updatedAt: 300,
    monitorId: '',
    layout: defaultLayout,
    profiles: [{ ...winBase, id: sharedWinId, title: '方案二日常挂机' }],
  };
  commitPresetsStore({ version: 1, activeId: preset2.id, presets: [preset1, preset2] });
  writeSharedGameRoot('D:\\Onmyoji');
  return { preset1, preset2 };
}

/** 构造完整通过原生创建、初始化与排列校验的 invoke 桩实现。 */
export function createLaunchInvokeStub(
  winId: string,
  pid = 4321,
): (command: string, args?: Record<string, unknown>) => Promise<unknown> {
  return async (command: string, args?: Record<string, unknown>) => {
    if (command === 'list_layout_monitors') return [monitorPrimary];
    if (command === 'get_launch_workload') return false;
    if (command === 'instance_status') return { pid: null, running: false };
    if (command === 'begin_launch_batch') return true;
    if (command === 'end_launch_batch') return undefined;
    if (command === 'create_batch_instances') {
      return {
        entries: [{ slot: 1, pid, created: true }],
        failure: null,
        cancelled: false,
        restart_required: false,
        worker_queue_ms: 1,
        operation_ms: 5,
      };
    }
    const input = (args?.input ?? {}) as Record<string, unknown>;
    if (command === 'initialize_instance') {
      return {
        plan_version: input.planVersion ?? null,
        visible: true,
        placed: false,
        error: null,
        resize: { client_width: 960, client_height: 540 },
        timing: {
          worker_queue_ms: 1,
          wait_ms: 5,
          queue_ms: 0,
          resize_ms: 5,
          visible_ms: 5,
          total_ms: 12,
        },
      };
    }
    if (command === 'arrange_ready_instances') {
      return {
        plan_version: input.planVersion ?? null,
        worker_queue_ms: 0,
        resolve_ms: 1,
        operation_ms: 2,
        total_ms: 3,
        engine: {
          count: 1,
          geometries: [
            {
              id: winId,
              monitor_id: monitorPrimary.id,
              left: 0,
              top: 0,
              width: 960,
              height: 540,
              client_width: 960,
              client_height: 540,
              border_left: 0,
              border_right: 0,
              border_top: 0,
              border_bottom: 0,
            },
          ],
          timing: { measure_ms: 1, plan_ms: 1, move_ms: 1, verify_ms: 0, moved: 1, unchanged: 0 },
        },
      };
    }
    return true;
  };
}
