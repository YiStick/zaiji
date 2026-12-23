/** @file 验证智能默认启动页规则、设置页切换与自动模式清空及应用初始化。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';
import { StartupPageSettings } from '../../src/features/settings/StartupPageSettings';
import { selectChoiceOption } from './ui-test-helpers';
import {
  hasConfiguredMultiLaunch,
  readStartupPage,
  readStartupPagePreference,
  resolveStartupPage,
  startupPageStorageKey,
  writeStartupPage,
  writeStartupPagePreference,
} from '../../src/features/settings/startup-page';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => []) }));

beforeEach(() => {
  localStorage.clear();
});

it('未显式设置时：新用户默认多开窗口，已有方案或目录配置时默认工作台', () => {
  expect(readStartupPagePreference()).toBe('auto');
  expect(hasConfiguredMultiLaunch()).toBe(false);
  expect(readStartupPage()).toBe('windows');
  expect(resolveStartupPage('invalid-page')).toBe('windows');

  /** 旧版默认空目录且未自定义的两窗不视为已配置方案。 */
  localStorage.setItem(
    'pinganchong-multi-v1',
    JSON.stringify({
      root: '',
      profiles: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          title: '',
          width: 1280,
          height: 720,
          x: 0,
          y: 0,
          selected: true,
        },
        {
          id: '22222222-2222-4222-8222-222222222222',
          title: '',
          width: 1280,
          height: 720,
          x: 0,
          y: 0,
          selected: true,
        },
      ],
    }),
  );
  expect(readStartupPage()).toBe('windows');

  /** 配置游戏目录或已存多开方案后，自动推荐默认进入工作台。 */
  localStorage.setItem(
    'pinganchong-multi-v1',
    JSON.stringify({ root: 'C:\\Games\\Onmyoji', profiles: [] }),
  );
  expect(hasConfiguredMultiLaunch()).toBe(true);
  expect(readStartupPage()).toBe('workbench');

  localStorage.clear();
  localStorage.setItem(
    'zaiji-multi-presets-v1',
    JSON.stringify({ version: 1, activeId: 'p1', presets: [{ id: 'p1' }] }),
  );
  expect(readStartupPage()).toBe('workbench');

  /** 显式指定启动页优先于自动推荐；恢复自动后清空覆盖键。 */
  expect(writeStartupPage('reading')).toBe(true);
  expect(localStorage.getItem(startupPageStorageKey)).toBe('reading');
  expect(readStartupPage()).toBe('reading');
  expect(writeStartupPagePreference('auto')).toBe(true);
  expect(localStorage.getItem(startupPageStorageKey)).toBeNull();
  expect(readStartupPage()).toBe('workbench');
});

it('设置页支持切换显式启动页并恢复自动推荐，清晰展示当前生效页', () => {
  render(<StartupPageSettings />);
  expect(screen.getByText(/当前生效启动页：多开窗口/)).toBeTruthy();

  selectChoiceOption('客户端启动页', '数据档案');
  expect(localStorage.getItem(startupPageStorageKey)).toBe('reading');
  expect(screen.getByText(/已固定进入「数据档案」/)).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: '恢复自动推荐' }));
  expect(localStorage.getItem(startupPageStorageKey)).toBeNull();
  expect(screen.getByText(/当前生效启动页：多开窗口/)).toBeTruthy();
});

it('应用首屏按智能规则启动：新用户进多开窗口，已配置方案进工作台，显式配置优先', async () => {
  const fresh = render(<App />);
  expect(
    await screen.findByRole('heading', { name: '多开窗口', level: 1 }, { timeout: 5000 }),
  ).toBeTruthy();
  fresh.unmount();

  localStorage.setItem(
    'zaiji-multi-presets-v1',
    JSON.stringify({ version: 1, activeId: 'p1', presets: [{ id: 'p1' }] }),
  );
  const configured = render(<App />);
  expect(
    await screen.findByRole('heading', { name: '工作台', level: 1 }, { timeout: 5000 }),
  ).toBeTruthy();
  configured.unmount();

  writeStartupPage('reading');
  render(<App />);
  expect(await screen.findByRole('heading', { name: '数据档案', level: 1 })).toBeTruthy();
});
