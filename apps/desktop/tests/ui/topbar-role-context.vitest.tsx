/** @file 验证顶栏角色上下文 10 显 9 隐白名单与原地「更新数据」按钮行为。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';
import { ROLE_CONTEXT_SECTIONS, shouldShowTopbarRoleContext } from '../../src/app/navigation';
import { saveArchive } from '../../src/features/account-read/services/archive-store';
import { workbenchSnapshots } from '../workbench-fixtures';

/** bridge 为受控原生桥接替身，避免访问真实游戏进程。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn(), listen: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: bridge.listen }));

/** 期望展示顶栏角色区的 10 个角色相关页面（含支持快照练度对比的式神推荐与阵容配置）。 */
const shownSections = [
  'workbench',
  'realm-card-synthesis',
  'shikigami-recommendations',
  'reading',
  'game-assets',
  'team-presets',
  'soul-calculator',
  'soul-analysis',
  'soul-discard',
  'lineup-configurations',
] as const;

/** 期望隐藏顶栏角色区的 9 个静态、配置与工具页面。 */
const hiddenSections = [
  'growth-calendar',
  'windows',
  'lineup-recommendations',
  'creator-recommendations',
  'fengmo',
  'virtual-location',
  'desktop-pet',
  'settings',
  'help',
] as const;

describe('顶栏角色上下文按页面职责显隐与原地更新数据', () => {
  beforeEach(async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    localStorage.clear();
    localStorage.setItem('zaiji-startup-page-v1', 'reading');
    bridge.invoke.mockReset().mockResolvedValue([]);
    bridge.listen.mockReset().mockResolvedValue(() => {});
    await saveArchive({
      id: 'role-0',
      accountKey: `1:${workbenchSnapshots[0].short_id}`,
      savedAt: workbenchSnapshots[0].captured_at ?? '',
      snapshot: workbenchSnapshots[0],
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('白名单精确覆盖 10 个展示页面与 9 个隐藏页面', () => {
    expect(ROLE_CONTEXT_SECTIONS.size).toBe(10);
    for (const id of shownSections) {
      expect(shouldShowTopbarRoleContext(id)).toBe(true);
    }
    for (const id of hiddenSections) {
      expect(shouldShowTopbarRoleContext(id)).toBe(false);
    }
  });

  it('数据页展示顶栏角色区并支持原地「更新数据」，静态/工具/配置页隐藏右侧角色区', async () => {
    render(<App />);
    const topbar = screen.getByRole('banner', { name: '应用顶栏' });
    await within(topbar).findByRole('button', { name: '切换角色' });

    /** 在游戏资产页点击顶栏「更新数据」应原地弹出单角色读取弹框，不离开游戏资产页。 */
    fireEvent.click(screen.getByRole('button', { name: '数据分析' }));
    fireEvent.click(screen.getByRole('button', { name: '游戏资产' }));
    await screen.findByRole('heading', { name: '游戏资产', level: 1 }, { timeout: 10000 });
    expect(within(topbar).getByRole('button', { name: '切换角色' })).toBeTruthy();
    expect(within(topbar).getByText('账号数据已读取')).toBeTruthy();
    const refreshButton = within(topbar).getByRole('button', { name: '更新当前角色数据' });
    fireEvent.click(refreshButton);
    const refreshDialog = await screen.findByRole('dialog', { name: '重新读取当前角色' });
    expect(refreshDialog).toBeTruthy();
    expect(screen.getByRole('heading', { name: '游戏资产', level: 1 })).toBeTruthy();
    fireEvent.click(await within(refreshDialog).findByRole('button', { name: '关闭' }));

    /** 导航到多个隐藏白名单外页面，验证顶栏仅保留面包屑，不渲染角色切换器、状态与更新按钮。 */
    fireEvent.click(screen.getByRole('button', { name: '阵容管理' }));
    for (const label of ['阵容推荐', '博主推荐', '设置', '帮助']) {
      fireEvent.click(screen.getByRole('button', { name: label }));
      expect(topbar.querySelector('.app-topbar-context')).toBeNull();
      expect(within(topbar).queryByRole('button', { name: '切换角色' })).toBeNull();
      expect(within(topbar).queryByRole('button', { name: '更新当前角色数据' })).toBeNull();
      expect(within(topbar).queryByText('账号数据已读取')).toBeNull();
    }
  }, 15000);
});
