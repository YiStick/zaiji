/** @file 验证多开分片加载失败时保留应用导航，并展示已有的明确失败提示。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';

vi.mock('../../src/features/multi-launch/MultiLaunchPage', () => {
  throw new Error('受控分片加载失败');
});
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => []) }));

it('页面加载失败不使整个应用空白，仍能切换到设置页', async () => {
  /** logged 隔离预期的 React 边界日志，测试结束后恢复控制台。 */
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '多开窗口' }));
    expect((await screen.findByRole('alert')).textContent).toContain('页面加载失败');
    fireEvent.click(screen.getByRole('button', { name: '设置' }));
    expect(await screen.findByRole('heading', { name: '主题设置' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '数据档案' })).toBeTruthy();
  } finally {
    logged.mockRestore();
  }
});
