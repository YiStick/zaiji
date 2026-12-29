/** @file 验证重构后的 5 大通用设置分区：精简主题画廊、布局设置、像素字号与数据存储诊断。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsPage } from '../../src/app/SettingsPage';
import type { ArchiveController } from '../../src/features/account-read/archives';
import { DataStorageSettings } from '../../src/features/settings/DataStorageSettings';
import { OfficialBannerSettings } from '../../src/features/settings/OfficialBannerSettings';
import { parseOfficialBannerManifest } from '../../src/features/settings/official-banner-client';
import {
  getAppearanceSnapshot,
  resetAppearanceToSystemDefault,
  syncAppearanceFromStorage,
} from '../../src/shared/stores/appearance-store';

const ipc = vi.hoisted(() => ({
  invoke: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => ipc.invoke(...args),
}));

/** 构造设置页单测使用的轻量归档控制器替身。 */
function makeMockArchive(): ArchiveController {
  return {
    records: [],
    limit: null,
    settingsReady: true,
    pending: 0,
    error: '',
    changeLimit: vi.fn(async () => true),
    save: vi.fn(),
    remove: vi.fn(),
    clear: vi.fn(),
    reload: vi.fn(),
  } as unknown as ArchiveController;
}

describe('5 大通用设置分区：精简外观、像素字号与数据诊断', () => {
  beforeEach(() => {
    ipc.invoke.mockReset().mockResolvedValue(false);
    Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
    localStorage.clear();
    syncAppearanceFromStorage();
    resetAppearanceToSystemDefault();
  });

  afterEach(() => {
    Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
  });

  it('渲染 5 大通用分区并去除工程色板/中性表面/JSON 导入，支持风格、布局、像素字号与诊断控制', () => {
    const onTheme = vi.fn();
    const { container } = render(
      <SettingsPage theme="dream" onTheme={onTheme} archive={makeMockArchive()} busy={false} />,
    );

    expect(screen.getByRole('heading', { name: '启动与常规' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: '主题设置' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: '布局设置' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: '字体设置' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: '数据与存储' })).toBeTruthy();

    // 确认客户端已彻底隐藏工程色板、中性表面微调与 JSON 配方导入框
    expect(screen.queryByRole('radiogroup', { name: '中性表面基调' })).toBeNull();
    expect(screen.queryByRole('radio', { name: '素宣和纸' })).toBeNull();
    expect(screen.queryByLabelText('自定义配方 JSON')).toBeNull();
    expect(screen.queryByRole('button', { name: '导入配方' })).toBeNull();
    expect(container.querySelector('.z-theme-gallery[data-variant="compact"]')).toBeTruthy();
    expect(container.querySelector('.z-theme-swatch-grid')).toBeNull();

    // 分区 2：外观风格 3 选 1 + 自动联动默认配色 + 精简主题画廊选择
    fireEvent.click(screen.getByRole('radio', { name: '极简暗色' }));
    expect(getAppearanceSnapshot().style).toBe('obsidian');
    expect(getAppearanceSnapshot().recipeId).toBe('system-obsidian');

    fireEvent.click(screen.getByRole('radio', { name: '平安手账' }));
    expect(getAppearanceSnapshot().style).toBe('journal');
    expect(getAppearanceSnapshot().recipeId).toBe('system-journal');

    fireEvent.click(screen.getByRole('button', { name: /梦山雪影/ }));
    expect(onTheme).toHaveBeenCalledWith('fox');
    expect(getAppearanceSnapshot().recipeId).toBe('fox');

    // 已选式神配色时切风格保留该式神配方
    fireEvent.click(screen.getByRole('radio', { name: '现代科技' }));
    expect(getAppearanceSnapshot().style).toBe('glass');
    expect(getAppearanceSnapshot().recipeId).toBe('fox');

    // 分区 3：布局设置（界面密度与界面圆角）
    fireEvent.click(screen.getByRole('radio', { name: '偏紧' }));
    expect(getAppearanceSnapshot().density).toBe('compact');
    fireEvent.click(screen.getByRole('radio', { name: '利落' }));
    expect(getAppearanceSnapshot().radius).toBe('sharp');
    fireEvent.click(screen.getByRole('radio', { name: '温润' }));
    expect(getAppearanceSnapshot().radius).toBe('soft');

    // 分区 4：字体种类（5 档开源字风）与像素字号（快捷胶囊 + 滑块 + 实时预览）
    fireEvent.click(screen.getByRole('radio', { name: '和风楷韵' }));
    expect(getAppearanceSnapshot().fontStyle).toBe('onmyoji');
    expect(document.documentElement.dataset.fontStyle).toBe('onmyoji');

    fireEvent.click(screen.getByRole('radio', { name: '极客等宽' }));
    expect(getAppearanceSnapshot().fontStyle).toBe('mono');
    expect(document.documentElement.dataset.fontStyle).toBe('mono');

    fireEvent.click(screen.getByRole('button', { name: '16px' }));
    expect(getAppearanceSnapshot().fontSizePx).toBe(16);
    expect(document.documentElement.dataset.fontSize).toBe('16');
    expect(document.documentElement.style.getPropertyValue('--z-font-size-px')).toBe('16px');
    expect(screen.getByText(/当前字号实时预览/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('正文字号滑块'), { target: { value: '17' } });
    expect(getAppearanceSnapshot().fontSizePx).toBe(17);
    expect(document.documentElement.dataset.fontSize).toBe('17');
    expect(document.documentElement.style.getPropertyValue('--z-font-size-px')).toBe('17px');

    // 网页模式下的绘卷同步与诊断降级提示
    fireEvent.click(screen.getByRole('button', { name: '立即检查官网绘卷' }));
    expect(screen.getByText(/在线同步每周三官网首屏绘卷/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '打开本地日志目录' }));
    fireEvent.click(screen.getByRole('button', { name: '导出脱敏诊断包 (.zip)' }));

    // 恢复默认外观同步复位风格、配色、字风与 14px 像素字号
    fireEvent.click(screen.getByRole('button', { name: '恢复默认外观' }));
    expect(getAppearanceSnapshot().style).toBe('glass');
    expect(getAppearanceSnapshot().recipeId).toBe('system');
    expect(getAppearanceSnapshot().fontStyle).toBe('modern');
    expect(getAppearanceSnapshot().fontSizePx).toBe(14);
    expect(document.documentElement.dataset.fontSize).toBe('14');
    expect(document.documentElement.style.getPropertyValue('--z-font-size-px')).toBe('14px');
  });

  it('在 Tauri 桌面桥接下支持庭院绘卷同步/切换/清理与数据存储诊断包导出', async () => {
    expect(parseOfficialBannerManifest(null).activeId).toBe('builtin-courtyard-v1');
    Object.defineProperty(window, '__TAURI_INTERNALS__', {
      value: {},
      configurable: true,
    });

    const twoBanners = {
      activeId: 'official-20261202',
      items: [
        {
          id: 'official-20261202',
          title: '官网绘卷 · 2026-12-02',
          fetchedAt: '2026-12-02',
          builtin: false,
        },
        {
          id: 'official-20261125',
          title: '官网绘卷 · 2026-11-25',
          fetchedAt: '2026-11-25',
          builtin: false,
        },
        {
          id: 'builtin-courtyard-v1',
          title: '平安月夜庭院（内置保底）',
          fetchedAt: '2026-01-01',
          builtin: true,
        },
      ],
    };

    ipc.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'list_official_banners' || cmd === 'sync_official_banner') return twoBanners;
      if (cmd === 'set_active_official_banner') {
        return { ...twoBanners, activeId: 'builtin-courtyard-v1' };
      }
      if (cmd === 'remove_cached_banner') {
        return { activeId: 'builtin-courtyard-v1', items: [twoBanners.items[2]] };
      }
      if (cmd === 'open_logs_directory') return 'D:/logs';
      if (cmd === 'export_diagnostic_bundle') return 'D:/diag.zip';
      return null;
    });

    render(
      <div>
        <OfficialBannerSettings />
        <DataStorageSettings archive={makeMockArchive()} busy={false} />
      </div>,
    );
    expect(await screen.findByText('官网绘卷 · 2026-11-25')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '立即检查官网绘卷' }));
    expect(await screen.findByText(/已完成官网绘卷检查与去重同步/)).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: '选用' })[0]!);
    await waitFor(() =>
      expect(ipc.invoke).toHaveBeenCalledWith('set_active_official_banner', expect.anything()),
    );

    fireEvent.click(screen.getAllByRole('button', { name: '清理' })[0]!);
    await waitFor(() =>
      expect(ipc.invoke).toHaveBeenCalledWith('remove_cached_banner', expect.anything()),
    );

    fireEvent.click(screen.getByRole('button', { name: '打开本地日志目录' }));
    expect(await screen.findByText(/D:\/logs/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '导出脱敏诊断包 (.zip)' }));
    expect(await screen.findByText(/D:\/diag\.zip/)).toBeTruthy();
  });
});
