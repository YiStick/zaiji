/** @file 验证虚拟定位 scheduler-unavailable 诚实状态映射与原型键穿透防护（PR-06B / H-07）。 */
import { describe, expect, it } from 'vitest';
import { describeStatus } from '../src/features/virtual-location/location-presets';

describe('describeStatus (PR-06B)', () => {
  it('为实机缺失 Cocos 主线程调度器的 Fail-Closed 状态提供明确安全提示', () => {
    const res = describeStatus('scheduler-unavailable');
    expect(res.tone).toBe('warn');
    expect(res.text).toContain('主线程调度');
    expect(res.text).toContain('暂停写入');
  });

  it('使用 Object.hasOwn 拦截 Object.prototype 原型属性键穿透', () => {
    for (const protoKey of ['__proto__', 'constructor', 'toString', 'valueOf']) {
      expect(describeStatus(protoKey)).toEqual({
        tone: 'bad',
        text: `未知状态：${protoKey}`,
      });
    }
  });
});
