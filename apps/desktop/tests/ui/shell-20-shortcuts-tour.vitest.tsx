/** @file 验证 W2.3 2.0 外壳：可折叠侧栏、全局快捷键（Ctrl+B/,/K/R）与标准漫游式引导。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';
import { SIDEBAR_COLLAPSED_STORAGE_KEY } from '../../src/app/SidebarShell';
import { dispatchClientIntent } from '../../src/shared/stores/window-intent-bus';

const bridge = vi.hoisted(() => ({ invoke: vi.fn(), listen: vi.fn(), emit: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: bridge.listen, emit: bridge.emit }));

describe('W2.3 2.0 应用外壳折叠、全局快捷键与漫游引导', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    localStorage.clear();
    localStorage.setItem('zaiji-startup-page-v1', 'reading');
    bridge.invoke.mockReset().mockResolvedValue([]);
    bridge.listen.mockReset().mockResolvedValue(() => {});
    bridge.emit.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('支持 Ctrl+B 与顶栏最左侧按钮折叠侧栏、保留侧栏品牌徽标、Ctrl+, 跳转设置与漫游引导', async () => {
    render(<App />);
    const sidebar = document.getElementById('z-shell-sidebar') as HTMLElement;
    const topbar = document.getElementById('z-shell-topbar') as HTMLElement;
    expect(sidebar.getAttribute('data-collapsed')).toBe('false');
    expect(sidebar.querySelector('.brand .brand-mark')).not.toBeNull();
    expect(sidebar.querySelector('.brand button')).toBeNull();

    const topbarLeft = topbar.querySelector('.app-topbar-left') as HTMLElement;
    const collapseBtn = within(topbarLeft).getByRole('button', { name: '折叠侧边导航' });
    const breadcrumbs = topbarLeft.querySelector('.app-breadcrumbs') as HTMLElement;
    expect(
      Boolean(collapseBtn.compareDocumentPosition(breadcrumbs) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(collapseBtn.getAttribute('aria-expanded')).toBe('true');

    fireEvent.click(collapseBtn);
    expect(sidebar.getAttribute('data-collapsed')).toBe('true');
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY)).toBe('true');
    expect(sidebar.querySelector('.brand .brand-mark')).not.toBeNull();
    expect(sidebar.querySelector('.brand button')).toBeNull();

    const expandBtn = within(topbarLeft).getByRole('button', { name: '展开侧边导航' });
    expect(expandBtn.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(expandBtn);
    expect(sidebar.getAttribute('data-collapsed')).toBe('false');

    fireEvent.keyDown(window, { key: 'b', ctrlKey: true });
    expect(sidebar.getAttribute('data-collapsed')).toBe('true');
    fireEvent.click(within(topbarLeft).getByRole('button', { name: '展开侧边导航' }));
    expect(sidebar.getAttribute('data-collapsed')).toBe('false');

    fireEvent.keyDown(window, { key: ',', ctrlKey: true });
    expect(await screen.findByRole('heading', { name: '设置', level: 1 })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '启动界面漫游导览' }));
    expect(
      await screen.findByRole('dialog', { name: '可折叠式神工具侧栏（Ctrl+B）' }),
    ).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });

    dispatchClientIntent({ type: 'start-roaming-tour', tourId: 'shell' });
    expect(
      await screen.findByRole('dialog', { name: '可折叠式神工具侧栏（Ctrl+B）' }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '跳过' }));

    fireEvent.keyDown(window, { key: 'r', ctrlKey: true });
    expect(await screen.findByRole('dialog', { name: '检测游戏客户端' })).toBeTruthy();
  });
});
