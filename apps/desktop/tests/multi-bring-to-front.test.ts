/** @file 验证窗口一键前置服务校验、文案格式化、方案/批量执行器与桌宠前置执行分支。 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InstanceStatus } from '../src/features/multi-launch/presets';
import {
  bringInstancesToFront,
  executeIdsBringToFront,
  executePresetBringToFront,
  formatBringToFrontMessage,
} from '../src/features/multi-launch/services/bring-to-front';
import { executePetPresetRequest } from '../src/features/multi-launch/services/pet-preset-executor';
import type { PresetActionContext } from '../src/features/multi-launch/services/preset-actions';
import { makeTestPreset, testMonitor } from './ui/workbench-presets-fixture';

/** 隔离原生 Tauri `invoke`，精确断言命令名、参数与错误传播。 */
const native = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));

/** 构造方案前置执行器所需的最小上下文。@param states 窗口运行态。@returns 上下文与回调间谍。 */
function makeActionContext(states: Record<string, InstanceStatus>) {
  const setMessage = vi.fn();
  const setError = vi.fn();
  const ctx: PresetActionContext = {
    accounts: [],
    monitors: [testMonitor],
    states,
    sized: { current: {} },
    initializing: { current: new Set<string>() },
    cancelBatch: { current: false },
    launching: { progress: null, begin: () => {}, update: () => {}, finish: () => {} },
    setStates: vi.fn(),
    setError,
    setMessage,
    setBusy: vi.fn(),
    refreshMonitors: vi.fn(async () => [testMonitor]),
  };
  return { ctx, setMessage, setError };
}

describe('窗口一键前置服务与桌宠执行器', () => {
  beforeEach(() => {
    native.invoke.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('覆盖文案格式化、标识去重、空列表短路与非法返回值拦截', async () => {
    expect(formatBringToFrontMessage({ brought: 0, restored: 0, missing: 1 })).toBe(
      '当前没有可前置的运行窗口。',
    );
    expect(formatBringToFrontMessage({ brought: 0, restored: 0, missing: 0 }, '魂土')).toBe(
      '「魂土」当前没有可前置的运行窗口。',
    );
    expect(formatBringToFrontMessage({ brought: 2, restored: 0, missing: 0 })).toBe(
      '已前置 2 个窗口。',
    );
    expect(formatBringToFrontMessage({ brought: 2, restored: 0, missing: 0 }, '魂土')).toBe(
      '已前置「魂土」的 2 个窗口。',
    );
    expect(formatBringToFrontMessage({ brought: 2, restored: 1, missing: 0 })).toBe(
      '已前置 2 个窗口（含恢复 1 个最小化窗口）。',
    );
    expect(formatBringToFrontMessage({ brought: 2, restored: 1, missing: 0 }, '魂土')).toBe(
      '已前置「魂土」的 2 个窗口（含恢复 1 个最小化窗口）。',
    );

    expect(await bringInstancesToFront(['', '  '])).toEqual({
      brought: 0,
      restored: 0,
      missing: 0,
    });
    expect(native.invoke).not.toHaveBeenCalled();

    native.invoke.mockResolvedValueOnce({ brought: 2, restored: 1, missing: 0 });
    expect(await bringInstancesToFront(['w1', 'w2', 'w1'])).toEqual({
      brought: 2,
      restored: 1,
      missing: 0,
    });
    expect(native.invoke).toHaveBeenCalledWith('bring_instances_to_front', { ids: ['w1', 'w2'] });

    native.invoke.mockResolvedValueOnce(null);
    await expect(bringInstancesToFront(['w1'])).rejects.toThrow('格式无效');
    native.invoke.mockResolvedValueOnce({ brought: 'bad', restored: 0, missing: 0 });
    await expect(bringInstancesToFront(['w1'])).rejects.toThrow('缺少有效计数字段');
  });

  it('覆盖 executePresetBringToFront 与 executeIdsBringToFront 空态、成功和异常反馈', async () => {
    const preset = makeTestPreset('p1', '魂土三开', true, 100);
    const emptyRun = makeActionContext({});
    await executePresetBringToFront(preset, emptyRun.ctx);
    expect(emptyRun.setMessage).toHaveBeenCalledWith('「魂土三开」当前没有可前置的运行窗口。');
    expect(native.invoke).not.toHaveBeenCalled();

    const okRun = makeActionContext({ 'p1-w1': { pid: 101, running: true } });
    native.invoke.mockResolvedValueOnce({ brought: 1, restored: 0, missing: 0 });
    await executePresetBringToFront(preset, okRun.ctx);
    expect(okRun.setMessage).toHaveBeenCalledWith('已前置「魂土三开」的 1 个窗口。');

    const failRun = makeActionContext({ 'p1-w1': { pid: 101, running: true } });
    native.invoke.mockRejectedValueOnce(new Error('denied'));
    await executePresetBringToFront(preset, failRun.ctx);
    expect(failRun.setError).toHaveBeenCalledWith('前置窗口失败：Error: denied');

    const setBusy = vi.fn();
    const setError = vi.fn();
    const setMessage = vi.fn();
    await executeIdsBringToFront([], { setBusy, setError, setMessage });
    expect(setMessage).toHaveBeenCalledWith('当前没有可前置的运行窗口。');

    native.invoke.mockRejectedValueOnce(new Error('ipc-fail'));
    await executeIdsBringToFront(['w1'], { setBusy, setError, setMessage });
    expect(setBusy).toHaveBeenNthCalledWith(1, 'front');
    expect(setBusy).toHaveBeenLastCalledWith('');
    expect(setError).toHaveBeenCalledWith('前置窗口失败：Error: ipc-fail');
  });

  it('覆盖 executePetPresetRequest 的 front 分支：网页回退、桌面探测前置与错误回传', async () => {
    const uid1 = '11111111-1111-4111-8111-111111111111';
    const uid2 = '22222222-2222-4222-8222-222222222222';
    const base = makeTestPreset('preset-huntu', '魂土双开', true, 200);
    const preset = {
      ...base,
      profiles: [
        { ...base.profiles[0], id: uid1 },
        { ...base.profiles[1], id: uid2 },
      ],
    };
    const store = new Map<string, string>([
      [
        'zaiji-multi-presets-v1',
        JSON.stringify({ version: 1, activeId: preset.id, presets: [preset] }),
      ],
    ]);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    });

    const webRes = await executePetPresetRequest({
      action: 'front',
      presetId: preset.id,
      accounts: [],
      desktop: false,
      onProgress: vi.fn(),
    });
    expect(webRes).toEqual({ level: 'info', message: '「魂土双开」当前没有可前置的运行窗口。' });

    const progress = vi.fn();
    native.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'get_launch_workload') return false;
      if (cmd === 'instance_status') return { pid: 501, running: true };
      if (cmd === 'bring_instances_to_front') return { brought: 2, restored: 1, missing: 0 };
      return undefined;
    });
    const okRes = await executePetPresetRequest({
      action: 'front',
      presetId: preset.id,
      accounts: [],
      desktop: true,
      onProgress: progress,
    });
    expect(progress).toHaveBeenCalledWith('正在前置「魂土双开」…');
    expect(native.invoke).toHaveBeenCalledWith('bring_instances_to_front', {
      ids: [uid1, uid2],
    });
    expect(okRes).toEqual({
      level: 'info',
      message: '已前置「魂土双开」的 2 个窗口（含恢复 1 个最小化窗口）。',
    });

    native.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'get_launch_workload') return false;
      if (cmd === 'instance_status') return { pid: 501, running: true };
      if (cmd === 'bring_instances_to_front') throw new Error('win32 failed');
      return undefined;
    });
    const errRes = await executePetPresetRequest({
      action: 'front',
      presetId: preset.id,
      accounts: [],
      desktop: true,
      onProgress: vi.fn(),
    });
    expect(errRes).toEqual({ level: 'error', message: '前置窗口失败：Error: win32 failed' });
  });
});
