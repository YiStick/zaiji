/** @file 工作台多开方案测试共用的数据构造与默认显示器夹具。 */
import type {
  InstanceStatus,
  LayoutMonitor,
  MultiPreset,
  PresetLaunchProgress,
} from '../../src/features/multi-launch/presets';

/** 测试用默认 1080p 主显示器夹具。 */
export const testMonitor: LayoutMonitor = {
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

/** 构造测试用多开方案。@param id 方案标识。@param name 方案名。@param pinned 是否置顶。@param updatedAt 更新时间。@param width 窗宽。@returns 方案对象。 */
export function makeTestPreset(
  id: string,
  name: string,
  pinned: boolean,
  updatedAt: number,
  width = 900,
): MultiPreset {
  return {
    id,
    name,
    pinned,
    updatedAt,
    monitorId: testMonitor.id,
    layout: { mode: 'grid', columns: 2, gap: 8, margin: 12 },
    profiles: [
      { id: `${id}-w1`, title: '一号', width, height: 500, x: 0, y: 0, selected: true },
      { id: `${id}-w2`, title: '二号', width, height: 500, x: 0, y: 0, selected: true },
    ],
  };
}

/** 构造全部停止的窗口状态映射。@param presets 方案列表。@returns 状态字典。 */
export function stoppedStatesFor(presets: readonly MultiPreset[]): Record<string, InstanceStatus> {
  return Object.fromEntries(
    presets.flatMap((preset) =>
      preset.profiles.map((profile) => [profile.id, { pid: null, running: false }]),
    ),
  );
}

/** 构造测试用启动进度快照。@param presetId 方案标识。@param presetName 方案名。@returns 进度对象。 */
export function makeLaunchProgress(presetId: string, presetName: string): PresetLaunchProgress {
  return {
    presetId,
    presetName,
    total: 2,
    created: 1,
    ready: 1,
    current: 2,
    title: '二号',
    stage: '正在启动窗口…',
    layoutDone: false,
  };
}
