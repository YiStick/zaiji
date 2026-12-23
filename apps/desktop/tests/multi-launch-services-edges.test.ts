/** @file 覆盖多开服务层边界：批量实例就绪校验与 client-settings 权威方案解析。 */
import { describe, expect, it, vi } from 'vitest';
import { parsePresetSettingsValues } from '../src/features/multi-launch/services/preset-settings-reader';

const native = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));

import { queryInstanceReadiness } from '../src/features/multi-launch/services/instance-readiness';

describe('instance-readiness 批量查询校验边界', () => {
  it('拒绝损坏状态、不匹配几何及顺序错误', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    for (const bad of [
      'not-array',
      [null],
      [{ id, ready: true, status: null, geometry: null }],
      [{ id, ready: false, status: { running: 'no', pid: null }, geometry: null }],
      [{ id, ready: false, status: { running: false, pid: null, recovered: 1 }, geometry: null }],
      [{ id, ready: false, status: { running: false, pid: 0 }, geometry: null }],
      [{ id, ready: false, status: { running: true, pid: null }, geometry: null }],
      [{ id, ready: true, status: { running: false, pid: null }, geometry: null }],
      [{ id, ready: true, status: { running: true, pid: 12 }, geometry: null }],
    ]) {
      native.invoke.mockResolvedValueOnce(bad);
      await expect(queryInstanceReadiness([id])).rejects.toThrow('批量窗口状态无效');
    }
    native.invoke.mockResolvedValueOnce([
      { id: 'other', ready: false, status: { running: false, pid: null }, geometry: null },
    ]);
    await expect(queryInstanceReadiness([id])).rejects.toThrow('批量窗口状态与请求不一致');
  });
});

describe('preset-settings-reader 损坏 JSON 与异常字段回退', () => {
  it('损坏 JSON、非法版本与越界窗口字段均安全回退', () => {
    const validId = '11111111-1111-4111-8111-111111111111';
    const corrupt = parsePresetSettingsValues({
      'pinganchong-multi-v1': '{bad',
      'pinganchong-multi-layout-v1': '{bad',
      'zaiji-multi-presets-v1': '{bad',
    });
    expect(corrupt.root).toBe('');
    expect(corrupt.presets[0]?.name).toBe('默认方案');

    const filtered = parsePresetSettingsValues({
      'pinganchong-multi-v1': JSON.stringify({ root: 'D:\\YYS', profiles: [null] }),
      'zaiji-multi-presets-v1': JSON.stringify({
        version: 1,
        activeId: 'missing',
        presets: [
          null,
          { id: 'p1', name: '  ', profiles: [] },
          {
            id: 'p1',
            name: '方案A',
            description: '备注',
            pinned: false,
            updatedAt: -1,
            layout: { mode: 'grid', columns: 2, gap: 0, margin: 0 },
            monitorId: 'm1',
            profiles: [
              null,
              { id: 'bad-uuid' },
              { id: validId, accountId: 'bad-acc' },
              { id: validId, selected: false, width: 99999, height: 1, x: -999, y: -5 },
            ],
          },
          { id: 'p1', name: '重复', profiles: [] },
        ],
      }),
    });
    expect(filtered.activeId).toBe('p1');
    expect(filtered.presets).toHaveLength(1);
    expect(filtered.presets[0]?.profiles[0]).toMatchObject({
      id: validId,
      selected: false,
      width: 1280,
      height: 720,
      x: 0,
      y: 0,
    });
  });
});
