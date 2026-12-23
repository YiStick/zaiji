/** @file 验证只读诊断的隐私白名单、未知状态与错误隔离，禁止将损坏诊断当成零成本。 */
import { expect, it } from 'vitest';
import { parseStartupResult } from '../src/features/multi-launch/model/startup-task';
import {
  parseMovementTiming,
  parseStartupDiagnostics,
} from '../src/features/multi-launch/model/startup-diagnostics';
import { startupOutcome } from './helpers/startup-outcome';

/** 仅使用人工数值，不读取游戏或用户配置。 */
const diagnostic = {
  resources: {
    enabled: true,
    available: true,
    cpu_ms: 340,
    read_bytes: 100,
    write_bytes: 0,
    other_bytes: 0,
    sampling_ms: 0.2,
    path: 'secret',
  },
  observation: { checks: 7, event_wakes: 3, timer_wakes: 3, subscribed: true, pid: 123 },
  position_trace: {
    before: [0, 0],
    after_placement: [20, 30],
    after_confirmation: [20, 30],
    after_clamp: [20, 30],
    account: 'secret',
  },
};
it('启动结果只保存数值白名单，缺失诊断明确标记', () => {
  const parsed = parseStartupResult({ ...startupOutcome(640, 360), ...diagnostic }, 640, 360);
  expect(parsed.ready).toBe(true);
  expect(parsed.diagnostics?.status).toBe('valid');
  expect(JSON.stringify(parsed.diagnostics)).not.toMatch(/secret|pid|account|path/);
  expect(parseStartupDiagnostics({})).toEqual({ status: 'missing' });
});
it('损坏的可选诊断不推翻真实尺寸，但明确标记无效', () => {
  const parsed = parseStartupResult(
    {
      ...startupOutcome(640, 360),
      ...diagnostic,
      resources: { ...diagnostic.resources, cpu_ms: -1 },
    },
    640,
    360,
  );
  expect(parsed.ready).toBe(true);
  expect(parsed.diagnostics).toEqual({ status: 'invalid' });
  expect(
    parseStartupDiagnostics({
      ...diagnostic,
      resources: { ...diagnostic.resources, available: false },
    }).status,
  ).toBe('invalid');
});
it('位移和计数须为安全整数，不接受未知字符串或NaN', () => {
  const input = {
    submit_ms: 1,
    observe_ms: 2,
    wait_ms: 16,
    caption_ms: 0.1,
    requests: 2,
    samples: 6,
    offsets: [
      [0, 2],
      [1, 0],
    ],
    private: 'secret',
  };
  expect(parseMovementTiming(input)?.offsets).toEqual([
    [0, 2],
    [1, 0],
  ]);
  expect(JSON.stringify(parseMovementTiming(input))).not.toContain('secret');
  expect(parseMovementTiming({ ...input, samples: 1.5 })).toBeUndefined();
  expect(parseMovementTiming({ ...input, offsets: [[NaN, 1]] })).toBeUndefined();
});
