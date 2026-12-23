/** @file 验证重叠定位与发现间隔的单因素快照、历史分组和诊断字段，不访问真实游戏。 */
import { afterEach, expect, it, vi } from 'vitest';
import { startupPreset } from '../src/features/multi-launch/model/startup-presets';
import { benchmarkExperiments } from '../src/features/multi-launch/model/benchmark-experiments';
import { initializeWindow } from '../src/features/multi-launch/services/initialize-window';
import {
  parseMovementTiming,
  parseStartupDiagnostics,
} from '../src/features/multi-launch/model/startup-diagnostics';
import { startupOutcome } from './helpers/startup-outcome';

/** 只模拟IPC结果，所有原生参数仍经过真实服务构造。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
afterEach(() => bridge.invoke.mockReset());
it('新默认和两个对照每次只改变一个机制，旧修订不套用新默认', () => {
  const current = startupPreset('default');
  expect(current).toMatchObject({ overlapPlacement: true, discoveryIntervalMs: 100 });
  expect(startupPreset('serial-placement')).toEqual({ ...current, overlapPlacement: false });
  expect(startupPreset('discovery-500ms')).toEqual({ ...current, discoveryIntervalMs: 500 });
  expect(benchmarkExperiments('startup-fixed-layout-v5', {})).toMatchObject({
    overlapPlacement: false,
    discoveryIntervalMs: 500,
  });
  expect(benchmarkExperiments('startup-overlapped-placement-v6', {})).toEqual({
    ...current,
    nativeCreation: false,
  });
  expect(benchmarkExperiments('unknown', {})).toBeNull();
});
it('同一轮固定控制传到原生，异步回调不重新读取新存储配置', async () => {
  bridge.invoke.mockResolvedValue({ ...startupOutcome(640, 360), plan_version: 'fixed' });
  await initializeWindow(
    { id: 'one', title: '', selected: true, width: 640, height: 360, x: 0, y: 0 },
    { profile: 'adaptive', asynchronous: true, concurrency: 4, scenario: 'warm' },
    undefined,
    undefined,
    undefined,
    { planVersion: 'fixed', overlapPlacement: false, discoveryIntervalMs: 500 },
  );
  expect(bridge.invoke).toHaveBeenCalledWith('initialize_instance', {
    input: expect.objectContaining({
      planVersion: 'fixed',
      overlapPlacement: false,
      discoveryIntervalMs: 500,
    }),
  });
});
it('重叠区间保留墙钟时长，未收到主窗口事件仍为空，不编造发现延迟', () => {
  const movement = {
    submit_ms: 1,
    observe_ms: 1,
    wait_ms: 0,
    caption_ms: 0.1,
    requests: 1,
    samples: 5,
    offsets: [[0, 2]],
    elapsed_ms: 751,
    overlapped: true,
  };
  expect(parseMovementTiming(movement)).toMatchObject({
    wait_ms: 0,
    elapsed_ms: 751,
    overlapped: true,
  });
  const parsed = parseStartupDiagnostics({
    resources: {
      enabled: false,
      available: false,
      cpu_ms: null,
      read_bytes: null,
      write_bytes: null,
      other_bytes: null,
      sampling_ms: 0,
    },
    observation: {
      checks: 32,
      event_wakes: 2,
      timer_wakes: 29,
      subscribed: true,
      interval_ms: 100,
      query_ms: 0.8,
      main_events: 0,
      other_wakes: 0,
      wait_failures: 0,
      found_after_timer: true,
      last_event_age_ms: null,
      max_event_delivery_ms: null,
      private: 'secret',
    },
    position_trace: null,
  });
  expect(parsed.status).toBe('valid');
  expect(parsed.observation).toMatchObject({
    interval_ms: 100,
    found_after_timer: true,
    last_event_age_ms: null,
  });
  expect(JSON.stringify(parsed)).not.toContain('secret');
});
