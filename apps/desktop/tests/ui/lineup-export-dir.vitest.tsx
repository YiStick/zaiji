/** @file 验证攻略一图流 PNG 导出弹窗的保存目录配置、完整路径提示、复制路径、打开位置与网页端回退。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const exportDirMocks = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  downloadCanvasPng: vi.fn(),
  renderGuideCardCanvas: vi.fn(),
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke: exportDirMocks.invoke }));
vi.mock('../../src/features/lineup-configurations/utils/lineup-qr', () => ({
  downloadCanvasPng: (...args: unknown[]) => exportDirMocks.downloadCanvasPng(...args),
}));
vi.mock('../../src/features/lineup-configurations/utils/lineup-export-canvas', () => ({
  renderGuideCardCanvas: (...args: unknown[]) => exportDirMocks.renderGuideCardCanvas(...args),
}));

import { LineupExportCardDialog } from '../../src/features/lineup-configurations/components/LineupExportCardDialog';
import { createBuiltinLineupDocuments } from '../../src/features/lineup-configurations/data/lineup-builtins';

const SAMPLE_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

beforeEach(() => {
  exportDirMocks.invoke.mockReset();
  exportDirMocks.downloadCanvasPng.mockReset();
  exportDirMocks.renderGuideCardCanvas.mockReset();
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(SAMPLE_DATA_URL);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('LineupExportCardDialog 保存位置配置与完整路径反馈', () => {
  it('桌面端支持默认/自定义/恢复目录，并在保存成功后展示完整路径、复制路径与打开位置', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    exportDirMocks.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'get_lineup_export_dir') {
        return { dir: 'C:\\Users\\demo\\Downloads', isCustom: false };
      }
      if (cmd === 'pick_lineup_export_dir') {
        return { dir: 'D:\\YYS-Guides', isCustom: true };
      }
      if (cmd === 'reset_lineup_export_dir') {
        return { dir: 'C:\\Users\\demo\\Downloads', isCustom: false };
      }
      if (cmd === 'save_lineup_export_png') {
        return 'D:\\YYS-Guides\\魂土18秒-guide.png';
      }
      if (cmd === 'reveal_exported_file') return undefined;
      return undefined;
    });

    const doc = { ...createBuiltinLineupDocuments()[0], title: '魂土18秒' };
    const onExported = vi.fn();
    render(
      <LineupExportCardDialog
        doc={doc}
        variant={doc.variants[0]}
        speedOrder={[]}
        theme="dream"
        onExported={onExported}
        onClose={vi.fn()}
      />,
    );

    // 1) 初始加载默认保存目录且不显示恢复默认按钮。
    expect(await screen.findByText('C:\\Users\\demo\\Downloads')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '恢复默认' })).toBeNull();

    // 2) 取消目录选择不改变当前目录。
    exportDirMocks.invoke.mockResolvedValueOnce(null);
    fireEvent.click(screen.getByRole('button', { name: '更改目录' }));
    await waitFor(() =>
      expect(exportDirMocks.invoke).toHaveBeenCalledWith('pick_lineup_export_dir'),
    );
    expect(screen.getByText('C:\\Users\\demo\\Downloads')).toBeTruthy();

    // 3) 选取自定义目录后显示新路径与“恢复默认”按钮。
    fireEvent.click(screen.getByRole('button', { name: '更改目录' }));
    expect(await screen.findByText('D:\\YYS-Guides')).toBeTruthy();
    expect(screen.getByRole('button', { name: '恢复默认' })).toBeTruthy();

    // 4) 点击保存后展示完整路径、调用复制路径与打开位置。
    fireEvent.click(screen.getByRole('button', { name: '下载高清攻略 PNG' }));
    expect(await screen.findByText('D:\\YYS-Guides\\魂土18秒-guide.png')).toBeTruthy();
    expect(onExported).toHaveBeenCalledWith('已保存至：D:\\YYS-Guides\\魂土18秒-guide.png');

    fireEvent.click(screen.getByRole('button', { name: '复制路径' }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith('D:\\YYS-Guides\\魂土18秒-guide.png'),
    );
    expect(await screen.findByRole('button', { name: '已复制' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '打开位置' }));
    await waitFor(() =>
      expect(exportDirMocks.invoke).toHaveBeenCalledWith('reveal_exported_file', {
        path: 'D:\\YYS-Guides\\魂土18秒-guide.png',
      }),
    );

    // 5) 点击恢复默认切回默认下载目录。
    fireEvent.click(screen.getByRole('button', { name: '恢复默认' }));
    expect(await screen.findByText('C:\\Users\\demo\\Downloads')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '恢复默认' })).toBeNull();
  });

  it('桌面端保存或打开位置失败时在弹窗内清晰报错', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    exportDirMocks.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'get_lineup_export_dir') {
        return { dir: 'C:\\Users\\demo\\Downloads', isCustom: false };
      }
      if (cmd === 'save_lineup_export_png') {
        throw new Error('磁盘空间不足');
      }
      return undefined;
    });

    const doc = createBuiltinLineupDocuments()[0];
    render(
      <LineupExportCardDialog
        doc={doc}
        variant={doc.variants[0]}
        speedOrder={[]}
        theme="dream"
        onExported={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    await screen.findByText('C:\\Users\\demo\\Downloads');
    fireEvent.click(screen.getByRole('button', { name: '下载高清攻略 PNG' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('磁盘空间不足')).toBeTruthy();
  });

  it('网页预览模式回退浏览器下载并展示默认下载目录提示', () => {
    const doc = createBuiltinLineupDocuments()[0];
    const onExported = vi.fn();
    render(
      <LineupExportCardDialog
        doc={doc}
        variant={doc.variants[0]}
        speedOrder={[]}
        theme="dream"
        onExported={onExported}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('浏览器默认下载目录')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '更改目录' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '下载高清攻略 PNG' }));
    expect(exportDirMocks.downloadCanvasPng).toHaveBeenCalledTimes(1);
    expect(screen.getByText('已触发浏览器下载（默认保存至浏览器下载目录）')).toBeTruthy();
    expect(onExported).toHaveBeenCalledWith('已导出 2x 高清攻略一图流 PNG');
  });
});
