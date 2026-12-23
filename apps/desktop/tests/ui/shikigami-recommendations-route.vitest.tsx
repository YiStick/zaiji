/** @file 验证从应用侧栏「养成规划 → 式神推荐」进入页面、面包屑、顶栏角色上下文与跨页跳转。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';

/** 原生命令使用受控空替身，避免访问真实游戏进程。 */
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => []) }));

afterEach(() => vi.unstubAllGlobals());

it('从养成规划进入式神推荐，展示面包屑与顶栏角色上下文并支持跳转阵容推荐', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  localStorage.clear();
  localStorage.setItem('zaiji-startup-page-v1', 'reading');

  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: '养成规划' }));
  fireEvent.click(screen.getByRole('button', { name: '式神推荐' }));

  await screen.findByRole('heading', { name: '式神推荐', level: 1 }, { timeout: 6000 });

  /** 校验面包屑归属「养成规划」且顶栏展示角色切换器。 */
  const breadcrumbs = screen.getByRole('navigation', { name: '面包屑' });
  expect(within(breadcrumbs).getByText('养成规划')).toBeTruthy();
  expect(within(breadcrumbs).getByText('式神推荐')).toBeTruthy();
  const topbar = screen.getByRole('banner', { name: '应用顶栏' });
  expect(within(topbar).getByText('尚未读取账号')).toBeTruthy();

  /** 打开首个式神详情并点击「前往阵容推荐页」，验证跳转到阵容推荐。 */
  fireEvent.click(screen.getAllByRole('button', { name: '详情与阵容' })[0]);
  const dialog = screen.getByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: '前往阵容推荐页' }));
  expect(
    await screen.findByRole('heading', { name: '阵容推荐', level: 1 }, { timeout: 6000 }),
  ).toBeTruthy();
}, 15000);
