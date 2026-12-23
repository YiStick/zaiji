/** @file 验证快照 JSON 文件导入导出弹框（桌面端目录选择/异步落盘/定位、Web 降级、v1/v2 导入校验与零 textarea）。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import {
  SnapshotJsonModal,
  buildScopedSnapshotExportJson,
} from '../../src/features/account-read/components/SnapshotJsonModal';
import type { AccountSnapshot } from '../../src/shared/types/account-types';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const mockedInvoke = vi.mocked(invoke);

const sampleSnapshot: AccountSnapshot = {
  name: '晴明大号',
  server_id: 10001,
  short_id: 1001,
  captured_at: '2026-12-07T08:00:00Z',
  heroes: [{ heroUid: 'h1', heroId: 335, name: '不知火', level: 40, star: 6 }],
  souls: [{ uid: 's1', suitId: 300010, name: '招财猫', strongLevel: 15, equipId: 120006 }],
  realm_cards: [{ uid: 'rc1', itemId: 1001 }],
  team_presets: {
    groups: [],
    teams: [{ id: 't1', name: '魂土队', onmyojiUid: '10', heroUids: ['h1'], loadouts: {} }],
    equipmentError: null,
  },
};

function makeJsonFile(name: string, text: string): File {
  const file = new File([text], name, { type: 'application/json' });
  Object.defineProperty(file, 'text', { value: async () => text });
  return file;
}

describe('SnapshotJsonModal 文件导入导出与品级组件适配', () => {
  beforeEach(() => {
    mockedInvoke.mockReset();
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  });

  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
    vi.restoreAllMocks();
  });

  it('桌面端支持目录查询/选择/重置、按需异步写盘、复制路径与打开位置且零 textarea', async () => {
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    mockedInvoke.mockImplementation(async (cmd) => {
      if (cmd === 'get_snapshot_export_dir') {
        return {
          path: 'C:\\Users\\demo\\Downloads\\崽记快照导出',
          isCustom: false,
          defaultPath: 'C:\\Users\\demo\\Downloads\\崽记快照导出',
        };
      }
      if (cmd === 'pick_snapshot_export_dir') {
        return {
          path: 'D:\\Backup\\ZaijiSnapshots',
          isCustom: true,
          defaultPath: 'C:\\Users\\demo\\Downloads\\崽记快照导出',
        };
      }
      if (cmd === 'reset_snapshot_export_dir') {
        return {
          path: 'C:\\Users\\demo\\Downloads\\崽记快照导出',
          isCustom: false,
          defaultPath: 'C:\\Users\\demo\\Downloads\\崽记快照导出',
        };
      }
      if (cmd === 'save_snapshot_export_json') {
        return {
          filePath: 'D:\\Backup\\ZaijiSnapshots\\snap.json',
          fileName: 'snap.json',
          bytes: 4096,
        };
      }
      if (cmd === 'reveal_exported_snapshot') return undefined;
      return null;
    });

    render(
      <SnapshotJsonModal
        open
        onClose={vi.fn()}
        activeSnapshot={sampleSnapshot}
        defaultScopes={['profile', 'shikigami', 'souls', 'presets', 'realm']}
        onImportSnapshot={vi.fn()}
      />,
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog.querySelector('textarea')).toBeNull();
    expect(await within(dialog).findByText('默认目录')).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: '浏览…' }));
    expect(await within(dialog).findByText('自定义目录')).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: '导出 JSON 文件' }));
    expect(await within(dialog).findByText('D:\\Backup\\ZaijiSnapshots\\snap.json')).toBeTruthy();
    expect(mockedInvoke).toHaveBeenCalledWith(
      'save_snapshot_export_json',
      expect.objectContaining({ directory: 'D:\\Backup\\ZaijiSnapshots' }),
    );

    fireEvent.click(within(dialog).getByRole('button', { name: '打开所在位置' }));
    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith('reveal_exported_snapshot', {
        path: 'D:\\Backup\\ZaijiSnapshots\\snap.json',
      });
    });

    fireEvent.click(within(dialog).getByRole('button', { name: '恢复默认' }));
    expect(await within(dialog).findByText('默认目录')).toBeTruthy();
  });

  it('Web 非桌面端提示浏览器默认下载目录，导出走 Blob 下载，导入支持文件校验与错误拦截', async () => {
    const onImport = vi.fn(async () => {});
    render(
      <SnapshotJsonModal
        open
        onClose={vi.fn()}
        activeSnapshot={sampleSnapshot}
        defaultScopes={['profile', 'souls']}
        onImportSnapshot={onImport}
      />,
    );

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/浏览器默认下载目录/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: '导出 JSON 文件' }));
    expect(await within(dialog).findByText(/已触发浏览器下载/)).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: '导入快照 JSON' }));
    const fileInput = dialog.querySelector('input[type="file"]') as HTMLInputElement;

    fireEvent.change(fileInput, {
      target: { files: [makeJsonFile('broken.json', '{invalid')] },
    });
    expect(await within(dialog).findByRole('alert')).toBeTruthy();

    const validJson = buildScopedSnapshotExportJson(sampleSnapshot, ['profile', 'souls']);
    fireEvent.change(fileInput, {
      target: { files: [makeJsonFile('valid.json', validJson)] },
    });
    expect(await within(dialog).findByText('晴明大号')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: '确认导入' }));
    await waitFor(() => expect(onImport).toHaveBeenCalledTimes(1));
  });
});
