/** @file 验证持久设置边界，损坏账号关联不能被过滤成空配置后自动保存。 */
import { describe, expect, it } from 'vitest';
import {
  parseClientSettings,
  validateClientSetting,
} from '../src/shared/preferences/client-settings-schema';

describe('持久设置迁移边界', () => {
  it('窗口标识或账号关联损坏时阻止迁移，不以空窗口替换', () => {
    /** key、id 固定业务键与不含账号信息的合法样本编号。 */
    const key = 'pinganchong-multi-v1';
    const id = '11111111-1111-4111-8111-111111111111';
    expect(() =>
      validateClientSetting(key, JSON.stringify({ root: 'game', profiles: [{ id: 'broken' }] })),
    ).toThrow();
    expect(() =>
      validateClientSetting(
        key,
        JSON.stringify({ root: 'game', profiles: [{ id, accountId: 'broken' }] }),
      ),
    ).toThrow();
    expect(() =>
      validateClientSetting(key, JSON.stringify({ root: 'game', profiles: [{ id }] })),
    ).not.toThrow();
  });

  it('排列参数越界时明确失败，合法旧版缺省字段仍可迁移', () => {
    /** key 是旧版沿用的排列设置键。 */
    const key = 'pinganchong-multi-layout-v1';
    expect(() => validateClientSetting(key, '{"columns":0,"gap":0}')).toThrow();
    expect(() => validateClientSetting(key, '{"columns":3,"gap":201}')).toThrow();
    expect(() => validateClientSetting(key, '{"columns":3,"gap":0}')).not.toThrow();
  });

  it('按 UTF-8 字节限制单项大小，拒绝未知设置键和未知文件版本', () => {
    expect(() => validateClientSetting('pinganchong-layout-monitor', '字'.repeat(90000))).toThrow();
    expect(() => parseClientSettings({ version: 2, values: {} })).toThrow();
    expect(() => parseClientSettings({ version: 1, values: { unknown: '[]' } })).toThrow();
  });

  it('主玩号设置仅接受 server_id:short_id 稳定身份键并拒绝非法格式', () => {
    /** key 为主玩号持久化白名单键。 */
    const key = 'zaiji-primary-account-v1';
    expect(() => validateClientSetting(key, '10017:100000001')).not.toThrow();
    expect(() => validateClientSetting(key, '')).toThrow();
    expect(() => validateClientSetting(key, '10017')).toThrow();
    expect(() => validateClientSetting(key, '10017:')).toThrow();
    expect(() => validateClientSetting(key, ':100000001')).toThrow();
    expect(() => validateClientSetting(key, '10017:1:2')).toThrow();
    expect(() => validateClientSetting(key, '10017:1\n')).toThrow();
  });
});
