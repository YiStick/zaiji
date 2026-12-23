/** @file 验证多开页按访问加载，且切换页面后保留状态与后台挂载。 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { createElement, useEffect, useState } from 'react';
import { expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';

/** page 控制页面分片的到达，记录加载次数和卸载次数。 */
const page = vi.hoisted(() => {
  /** release 放行模拟模块；pending 让加载提示可以被观察。 */
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { release, pending, load: vi.fn(), dispose: vi.fn() };
});
vi.mock('../../src/features/multi-launch/MultiLaunchPage', async () => {
  page.load();
  await page.pending;
  return {
    /** 模拟多开页的本地配置，检查离页后仍保持同一挂载实例。@returns 配置输入框。 */
    MultiLaunchPage: function MultiLaunchPage() {
      /** value/setValue 模拟未保存的窗口备注。 */
      const [value, setValue] = useState('');
      useEffect(() => () => page.dispose(), []);
      return createElement('input', {
        'aria-label': '测试窗口备注',
        value,
        onChange: (event: { target: { value: string } }) => setValue(event.target.value),
      });
    },
  };
});
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => []) }));

it('首屏不加载多开页，首次访问显示状态，离开后保留页面配置', async () => {
  localStorage.clear();
  localStorage.setItem('zaiji-startup-page-v1', 'reading');
  /** view 用于验证整个应用退出时才卸载后台页面。 */
  const view = render(<App />);
  expect(page.load).not.toHaveBeenCalled();
  expect(screen.queryByLabelText('测试窗口备注')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '多开窗口' }));
  expect(screen.getByText('正在加载多开窗口…').getAttribute('role')).toBe('status');
  await act(async () => {
    page.release();
    await page.pending;
  });
  fireEvent.change(await screen.findByLabelText('测试窗口备注'), { target: { value: '保留备注' } });
  fireEvent.click(screen.getByRole('button', { name: '设置' }));
  expect(screen.getByLabelText('测试窗口备注').closest('[hidden]')).toBeTruthy();
  expect(page.dispose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '多开窗口' }));
  expect((screen.getByLabelText('测试窗口备注') as HTMLInputElement).value).toBe('保留备注');
  expect(page.load).toHaveBeenCalledOnce();
  view.unmount();
  expect(page.dispose).toHaveBeenCalledOnce();
});
