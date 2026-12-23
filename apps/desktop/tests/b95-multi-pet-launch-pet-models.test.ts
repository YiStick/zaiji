/** @file 补齐 multi-launch、desktop-pet 与 virtual-location 纯模型边缘分支。 */
import { describe, expect, it } from 'vitest';
import { normalizePetDownloadSource } from '../src/features/desktop-pet/model/pet-download-source';
import { parseRemotePetCatalog } from '../src/features/desktop-pet/model/pet-remote-catalog-parser';
import { parseLaunchPreparation } from '../src/features/multi-launch/model/launch-preparation';
import { parseNativeCreation } from '../src/features/multi-launch/model/native-creation';
import { buildPetPresetMenuEntry } from '../src/features/multi-launch/model/pet-preset-menu-model';
import { evaluatePresetRunState } from '../src/features/multi-launch/model/preset-run-state';
import type { MultiPreset } from '../src/features/multi-launch/model/preset-types';
import { parseStartupLayout } from '../src/features/multi-launch/model/startup-layout';
import { fitHorizontalEdges } from '../src/features/multi-launch/model/window-edge-positions';

describe('b95 multi-launch 纯模型校验与贴边分支', () => {
  it('覆盖 fitHorizontalEdges 无 border 贴边超宽与刻意叠放分支', () => {
    const row = [
      { id: 'a', x: 0, y: 0, width: 600, height: 400 },
      { id: 'b', x: 500, y: 0, width: 600, height: 400 },
    ];
    expect(fitHorizontalEdges(row, { width: 1000 })[0].x).toBe(0);
    const nonOverlapOverflow = [
      { id: 'a', x: 0, y: 0, width: 600, height: 400 },
      { id: 'b', x: 600, y: 0, width: 600, height: 400 },
    ];
    expect(fitHorizontalEdges(nonOverlapOverflow, { width: 1100 })[0].x).toBe(0);
  });

  it('覆盖 parseStartupLayout、parseLaunchPreparation 与 parseNativeCreation 校验分支', () => {
    const geom = {
      id: 'w1',
      left: 0,
      top: 0,
      width: 816,
      height: 639,
      client_width: 800,
      client_height: 600,
      border_left: 8,
      border_right: 8,
      monitor_id: 'm1',
    };
    expect(() =>
      parseStartupLayout(
        {
          worker_queue_ms: 10,
          resolve_ms: 10,
          operation_ms: 10,
          total_ms: 5,
          engine: {
            count: 1,
            geometries: [geom],
            timing: {
              moved: 1,
              unchanged: 0,
              measure_ms: 1,
              plan_ms: 1,
              move_ms: 1,
              verify_ms: 1,
              position: 'bad',
            },
          },
        },
        ['w1'],
      ),
    ).toThrow('计时矛盾');

    expect(parseLaunchPreparation(null)).toBeUndefined();
    expect(
      parseLaunchPreparation({ budget_bytes: -1, read_bytes: 0, file_count: 1, elapsed_ms: 1 }),
    ).toBeUndefined();
    expect(
      parseLaunchPreparation({ budget_bytes: 100, read_bytes: 200, file_count: 1, elapsed_ms: 1 }),
    ).toBeUndefined();

    expect(() =>
      parseNativeCreation(
        {
          entries: [{ slot: 1, pid: 10, created: true }],
          cancelled: false,
          failure: null,
          restart_required: 'yes',
          worker_queue_ms: 1,
          operation_ms: 1,
        },
        1,
      ),
    ).toThrow('批量更新结果无效');
    expect(() =>
      parseNativeCreation(
        {
          entries: [{ slot: 1, pid: 10, created: true }],
          cancelled: false,
          failure: { slot: 1, error: 'err' },
          worker_queue_ms: 1,
          operation_ms: 1,
        },
        1,
      ),
    ).toThrow('错误归属无效');
    expect(() =>
      parseNativeCreation(
        {
          entries: [{ slot: 1, pid: 10, created: true }],
          cancelled: false,
          failure: null,
          worker_queue_ms: -5,
          operation_ms: 1,
        },
        1,
      ),
    ).toThrow('计时无效');
  });

  it('覆盖 pet-download-source、pet-remote-catalog-parser、pet-preset-menu-model 与 preset-run-state 分支', () => {
    expect(
      normalizePetDownloadSource({
        repo: 123 as unknown as string,
        releaseTag: '',
        mirrorPrefix: null as unknown as string,
      }),
    ).toEqual({ repo: '', releaseTag: 'pet-models-v1', mirrorPrefix: '' });

    const cat = parseRemotePetCatalog({
      version: 1,
      models: [
        {
          id: 'test-pet',
          hero: '测试',
          skin: '皮肤',
          version: '1.0.0',
          assetFile: 'test-pet.zip',
          sizeBytes: 100,
          sha256: 'a'.repeat(64),
          portrait: '/p.png',
          description: 'desc',
          entrance: 'born',
        },
      ],
    });
    expect(cat?.models[0].entrance).toBe('born');

    const emptyPreset: MultiPreset = {
      id: 'p0',
      name: '空方案',
      pinned: true,
      updatedAt: 1,
      monitorId: '',
      layout: { mode: 'grid', columns: 2, gap: 0, margin: 0 },
      profiles: [],
    };
    expect(
      evaluatePresetRunState({
        preset: null,
        summary: null,
        rootConfigured: true,
        isBusy: false,
      }).launchDisabledReason,
    ).toBe('no-preset');
    expect(
      evaluatePresetRunState({
        preset: emptyPreset,
        summary: { total: 0, selected: 0, running: 0, startable: 0, unknown: 0, status: 'idle' },
        rootConfigured: true,
        isBusy: false,
      }).launchDisabledReason,
    ).toBe('no-selected');
    expect(
      evaluatePresetRunState({
        preset: {
          ...emptyPreset,
          profiles: [{ id: 'w1', title: '1', width: 800, height: 600, x: 0, y: 0, selected: true }],
        },
        summary: { total: 1, selected: 1, running: 0, startable: 0, unknown: 1, status: 'idle' },
        rootConfigured: true,
        isBusy: false,
      }).launchDisabledReason,
    ).toBe('unknown');

    expect(
      buildPetPresetMenuEntry({
        presets: [],
        states: {},
        rootConfigured: false,
        loading: false,
        isLaunchBusy: false,
        pendingAction: '',
      }).label,
    ).toContain('配置目录');
    expect(
      buildPetPresetMenuEntry({
        presets: [emptyPreset],
        states: {},
        rootConfigured: true,
        loading: false,
        isLaunchBusy: false,
        pendingAction: '',
      }).label,
    ).toContain('勾选窗口');
  });
});
