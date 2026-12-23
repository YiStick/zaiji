/** @file 验证原生诊断的数值校验、历史长度约束及允许字段提取。 */
import { expect, it } from 'vitest';
import type { NativeResizeTiming } from '../src/features/multi-launch/model/resize-timing';
import { parseNativeResizeTiming } from '../src/features/multi-launch/model/resize-timing';
import { nativeResizeTiming } from './helpers/native-resize-timing';

it('保存允许的阶段与像素字段，丢弃协议外的身份或路径信息', () => {
  /** expected 是完整合法样本，extra 包含不允许写入启动计时记录的额外字段。 */
  const expected = nativeResizeTiming();
  const extra = {
    ...expected,
    account: 'private-account',
    path: 'private-path',
    steps: expected.steps.map((step) => ({ ...step, pid: 12 })),
  };
  const parsed = parseNativeResizeTiming(extra);
  expect(parsed).toEqual(expected);
  expect(JSON.stringify(parsed)).not.toMatch(/private|pid|path|account/);
  expect(parsed?.steps).not.toBe(expected.steps);
});

/** 每个工厂从合法样本构造一种异常；所有异常都应忽略诊断并保留窗口操作本身。 */
const invalidCases: Array<[string, (sample: NativeResizeTiming) => unknown]> = [
  ['缺少诊断', () => undefined],
  ['非对象', () => []],
  ['缺少字段', () => ({})],
  ['非有限耗时', (sample) => ({ ...sample, set_pos_ms: Infinity })],
  ['负数耗时', (sample) => ({ ...sample, retry_wait_ms: -1 })],
  ['非整数次数', (sample) => ({ ...sample, reads: 1.5 })],
  ['超量请求', (sample) => ({ ...sample, requests: 31 })],
  ['超量读取', (sample) => ({ ...sample, reads: 1025 })],
  ['异步提交超出请求数', (sample) => ({ ...sample, async_requests: 2 })],
  ['非法事件计数', (sample) => ({ ...sample, event_wakes: -1 })],
  ['超量复测', (sample) => ({ ...sample, confirm_samples: 94 })],
  ['失败次数冲突', (sample) => ({ ...sample, flush_failures: 2 })],
  ['步骤数量冲突', (sample) => ({ ...sample, steps: [] })],
  [
    '过长步骤历史',
    (sample) => ({ ...sample, steps: Array.from({ length: 31 }, () => sample.steps[0]) }),
  ],
  ['非法步骤', (sample) => ({ ...sample, steps: [null] })],
  [
    '非法步骤尺寸',
    (sample) => ({ ...sample, steps: [{ ...sample.steps[0], client_height: NaN }] }),
  ],
  ['非法步骤耗时', (sample) => ({ ...sample, steps: [{ ...sample.steps[0], flush_ms: '1' }] })],
  ['非法初始尺寸', (sample) => ({ ...sample, initial_width: 65536 })],
];
it.each(invalidCases)('%s不进入性能记录', (_name, create) => {
  expect(parseNativeResizeTiming(create(nativeResizeTiming()))).toBeUndefined();
});

it('已经精确的窗口允许零次请求和三次稳定复测', () => {
  /** sample 模拟未再触发任何原生尺寸消息的窗口。 */
  const sample = { ...nativeResizeTiming(), requests: 0, reads: 4, steps: [] };
  expect(parseNativeResizeTiming(sample)).toEqual(sample);
});
