/** @file 验证共享多开方案与客户端设置白名单的边界与异常分支。 */
import { describe, expect, it } from 'vitest';
import {
  parseClientSettings,
  validateClientSetting,
} from '../src/shared/preferences/client-settings-schema';
import {
  isValidLayoutSetting,
  isValidWindowProfileRecord,
  validateMultiPresetsPayload,
} from '../src/shared/preferences/multi-presets-schema';

/** 构造合法的多开方案样例，供各异常测试逐字段破坏。 */
function makeValidPreset(id = 'preset-1') {
  return {
    id,
    name: '日常方案',
    description: '说明',
    pinned: false,
    updatedAt: 1700000000,
    monitorId: 'DISPLAY1',
    layout: { columns: 2, gap: 8, mode: 'grid', margin: 12 },
    profiles: [{ id: '11111111-1111-1111-1111-111111111111', accountId: null }],
  };
}

describe('multi-presets-schema 与 client-settings-schema 边界校验', () => {
  it('覆盖排列设置、窗口记录及多开方案载荷的各类非法输入', () => {
    expect(isValidLayoutSetting(null, false)).toBe(false);
    expect(isValidLayoutSetting({ columns: 0, gap: 0 }, false)).toBe(false);
    expect(isValidLayoutSetting({ columns: 2, gap: 8, mode: 'invalid' }, true)).toBe(false);
    expect(isValidLayoutSetting({ columns: 2, gap: 8, mode: 'grid', margin: -1 }, true)).toBe(
      false,
    );
    expect(isValidLayoutSetting({ columns: 2, gap: 8 }, false)).toBe(true);

    expect(isValidWindowProfileRecord(null)).toBe(false);
    expect(isValidWindowProfileRecord({ id: 'bad-id' })).toBe(false);
    expect(
      isValidWindowProfileRecord({
        id: '11111111-1111-1111-1111-111111111111',
        accountId: 'bad-account',
      }),
    ).toBe(false);

    expect(() => validateMultiPresetsPayload(null)).toThrow('格式无效');
    expect(() =>
      validateMultiPresetsPayload({ version: 2, activeId: 'a', presets: [makeValidPreset('a')] }),
    ).toThrow('列表或版本无效');
    expect(() =>
      validateMultiPresetsPayload({
        version: 1,
        activeId: 'a',
        presets: [{ ...makeValidPreset('a'), description: 'x'.repeat(121) }],
      }),
    ).toThrow('列表或版本无效');
    expect(() =>
      validateMultiPresetsPayload({
        version: 1,
        activeId: 'a',
        presets: [{ ...makeValidPreset('a'), pinned: 'yes' }],
      }),
    ).toThrow('列表或版本无效');
    expect(() =>
      validateMultiPresetsPayload({
        version: 1,
        activeId: 'a',
        presets: [{ ...makeValidPreset('a'), updatedAt: -1 }],
      }),
    ).toThrow('列表或版本无效');
    expect(() =>
      validateMultiPresetsPayload({
        version: 1,
        activeId: 'a',
        presets: [{ ...makeValidPreset('a'), monitorId: 'm'.repeat(129) }],
      }),
    ).toThrow('列表或版本无效');
    expect(() =>
      validateMultiPresetsPayload({
        version: 1,
        activeId: 'missing',
        presets: [makeValidPreset('a')],
      }),
    ).toThrow('不存在');
  });

  it('覆盖 client-settings-schema 各类白名单校验与 parseClientSettings 边界', () => {
    expect(() => validateClientSetting('zaiji-startup-page-v1', 'nonexistent')).toThrow(
      '启动页设置无效',
    );
    expect(() => validateClientSetting('zaiji-primary-account-v1', 'bad')).toThrow(
      '主玩号身份设置无效',
    );
    expect(() => validateClientSetting('zaiji-soul-scoring-v1', '{"version":2}')).toThrow(
      '御魂评分配置格式或版本无效',
    );
    expect(() => validateClientSetting('zaiji-binding-feedback-v1', '[123]')).toThrow(
      '通知记录格式无效',
    );
    expect(() => validateClientSetting('pinganchong-window-frames-v1', '{}')).toThrow(
      '窗口边框缓存格式无效',
    );
    expect(() => validateClientSetting('pinganchong-multi-v1', '[]')).toThrow('多开设置格式无效');
    expect(() => validateClientSetting('pinganchong-multi-layout-v1', '{"columns":0}')).toThrow(
      '排列设置格式无效',
    );
    expect(() => parseClientSettings({ version: 1, values: { a: 123 } })).toThrow(
      '本机设置内容无效',
    );
  });
});
