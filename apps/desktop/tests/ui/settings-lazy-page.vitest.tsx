/** @file 验证设置代码退出启动依赖，首次访问加载且后续导航保持可用。 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';

/** page 记录模块请求并允许测试在用户可见的加载阶段暂停。 */
const page = vi.hoisted(() => {
  /** release 放行模块，pending 隔离模块到达时间。 */
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { release, pending, load: vi.fn() };
});
vi.mock('../../src/app/SettingsPage', async () => {
  page.load();
  await page.pending;
  return { SettingsPage: () => createElement('h1', null, '设置验收') };
});
/** 导航测试不访问真实进程或本机原生配置。 */
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => []) }));

it('首次读取页面不请求设置分片，访问后只加载一次', async () => {
  localStorage.clear();
  localStorage.setItem('zaiji-startup-page-v1', 'reading');
  render(<App />);
  expect(page.load).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '设置' }));
  expect(screen.getByRole('status').textContent).toBe('正在加载设置…');
  await act(async () => {
    page.release();
    await page.pending;
  });
  expect(await screen.findByRole('heading', { name: '设置验收' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '数据档案' }));
  expect(await screen.findByRole('heading', { name: '数据档案' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '设置' }));
  expect(await screen.findByRole('heading', { name: '设置验收' })).toBeTruthy();
  expect(page.load).toHaveBeenCalledOnce();
});
