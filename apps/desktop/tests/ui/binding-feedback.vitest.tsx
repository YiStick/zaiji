/** @file 验证一分钟提醒、已登录后撤回提醒、已关闭后成功和每轮只通知一次。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import { BindingFeedback } from '../../src/features/multi-launch/components/BindingFeedback';
import type { MultiAccount } from '../../src/features/multi-launch/model/multi-account-types';
import { waitForDialogClosed } from './ui-test-helpers';

/** 模拟后台计时已到一分钟、仍未登录的单次绑定。 */
const pending: MultiAccount = {
  id: 'account',
  label: '角色-追月逐兔',
  role: null,
  running: true,
  window_id: 'binding',
  binding_window_id: 'binding',
  binding_reminded: true,
  binding_logged_in: false,
  binding_verified: false,
  binding_closed: false,
};

beforeEach(() => localStorage.clear());

it('后台一分钟状态到达后显示模态提醒，登录后自动撤下', async () => {
  const view = render(<BindingFeedback accounts={[{ ...pending, binding_reminded: false }]} />);
  expect(screen.queryByRole('dialog')).toBeNull();
  view.rerender(<BindingFeedback accounts={[pending]} />);
  expect(screen.getByRole('dialog', { name: '请扫码绑定账号' })).toBeTruthy();
  view.rerender(<BindingFeedback accounts={[{ ...pending, binding_logged_in: true }]} />);
  await waitForDialogClosed('dialog', '请扫码绑定账号');
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('确认一次后刷新不再重复提醒，成功后仍显示独立的成功通知', () => {
  const view = render(<BindingFeedback accounts={[pending]} />);
  fireEvent.click(screen.getByRole('button', { name: '知道了' }));
  view.unmount();
  const reopened = render(<BindingFeedback accounts={[pending]} />);
  expect(screen.queryByRole('dialog')).toBeNull();
  reopened.rerender(
    <BindingFeedback
      accounts={[
        {
          ...pending,
          role: { name: '角色', server_id: 10022, short_id: 1 },
          binding_logged_in: true,
          binding_verified: true,
          binding_closed: true,
          running: false,
        },
      ]}
    />,
  );
  expect(screen.getByRole('dialog', { name: '账号绑定成功' })).toBeTruthy();
  expect(screen.getByText(/游戏窗口已无损保留并继续运行/)).toBeTruthy();
});

it('仅扫码登录但尚未完成身份核实时不提前报成功，核实完成且保留窗口运行时立即弹出成功通知', () => {
  const view = render(
    <BindingFeedback
      accounts={[{ ...pending, binding_logged_in: true, binding_verified: false }]}
    />,
  );
  expect(screen.queryByRole('dialog')).toBeNull();
  view.rerender(
    <BindingFeedback
      accounts={[
        {
          ...pending,
          role: { name: '角色', server_id: 10022, short_id: 1 },
          binding_logged_in: true,
          binding_verified: true,
          binding_closed: false,
          running: true,
        },
      ]}
    />,
  );
  expect(screen.getByRole('dialog', { name: '账号绑定成功' })).toBeTruthy();
  expect(screen.getByText(/游戏窗口已无损保留并继续运行/)).toBeTruthy();
});

it('已读缓存丢失时，启动恢复的历史绑定不重新弹出；本次新完成的绑定仍提示', () => {
  /** completed 模拟启动前已经保存的历史账号，不依赖浏览器已读缓存。 */
  const completed = { ...pending, binding_verified: true, binding_closed: true, running: false };
  const view = render(<BindingFeedback accounts={[]} ready={false} />);
  view.rerender(<BindingFeedback accounts={[completed]} ready />);
  expect(screen.queryByRole('dialog')).toBeNull();
  view.rerender(
    <BindingFeedback
      accounts={[completed, { ...pending, id: 'new', binding_window_id: 'new' }]}
      ready
    />,
  );
  view.rerender(
    <BindingFeedback
      accounts={[completed, { ...completed, id: 'new', binding_window_id: 'new' }]}
      ready
    />,
  );
  expect(screen.getByRole('dialog', { name: '账号绑定成功' })).toBeTruthy();
});
