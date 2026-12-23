/** @file 验证阵容管理入口按需加载正式推荐页，而非规划占位。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';

/** 不连接原生后端，导航验收不读取游戏或保存本机配置。 */
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => []) }));

it('阵容推荐子菜单实际显示资料与配置详情入口', async () => {
  localStorage.clear();
  localStorage.setItem('zaiji-startup-page-v1', 'reading');
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: '阵容管理' }));
  fireEvent.click(screen.getByRole('button', { name: '阵容推荐' }));
  expect(await screen.findByRole('heading', { level: 1, name: '阵容推荐' })).toBeTruthy();
  expect(screen.getByText('共 143 套阵容')).toBeTruthy();
  expect(screen.getAllByRole('button', { name: '配置详情' })).toHaveLength(12);
  expect(screen.queryByText('此页面正在规划中，敬请期待。')).toBeNull();
});
