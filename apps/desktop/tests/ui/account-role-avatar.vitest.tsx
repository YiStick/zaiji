/** @file 验证公共角色头像组件、头像框叠层降级及多页面接入渲染。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AccountOverview } from '../../src/features/account-read/components/AccountOverview';
import { AccountSwitcher } from '../../src/features/account-read/components/AccountSwitcher';
import { SingleRoleReadDialog } from '../../src/features/account-read/components/SingleRoleReadDialog';
import { AccountRoleAvatar, RoleSwitcher } from '@zaiji/game-assets';
import { ChoiceMenu } from '@zaiji/ui';
import { getChoiceTrigger } from './ui-test-helpers';

/** 受限本地头像缓存协议地址样例。 */
const LOCAL_AVATAR =
  'http://avatar.localhost/0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef.png';

describe('AccountRoleAvatar 公共组件', () => {
  it('支持本地头像协议、平滑显影、错误回退首字及头像框独立降级', async () => {
    const view = render(
      <AccountRoleAvatar
        name="晴明测试"
        avatarUrl={LOCAL_AVATAR}
        frameUrl="/assets/cosmetics/frame-901756.png"
        size="lg"
      />,
    );
    const root = view.container.querySelector('.role-avatar') as HTMLElement;
    expect(root.getAttribute('data-size')).toBe('lg');
    expect(root.getAttribute('data-has-image')).toBeNull();
    expect(view.getByText('晴')).toBeTruthy();

    await waitFor(() => {
      expect(view.container.querySelector('.role-avatar-image')?.getAttribute('src')).toBe(
        LOCAL_AVATAR,
      );
      expect(view.container.querySelector('.role-avatar-frame')?.getAttribute('src')).toBe(
        '/assets/cosmetics/frame-901756.png',
      );
    });

    const avatarImg = view.container.querySelector('.role-avatar-image') as HTMLImageElement;
    const frameImg = view.container.querySelector('.role-avatar-frame') as HTMLImageElement;
    fireEvent.load(avatarImg);
    fireEvent.load(frameImg);
    expect(root.getAttribute('data-has-image')).toBe('true');
    expect(root.getAttribute('data-has-frame')).toBe('true');
    /** 头像框异常静默隐藏框层，保留主头像；主头像异常无缝回退首字印章。 */
    fireEvent.error(frameImg);
    expect(view.container.querySelector('.role-avatar-frame')).toBeNull();
    expect(view.container.querySelector('.role-avatar-image')).not.toBeNull();
    fireEvent.error(avatarImg);
    expect(view.container.querySelector('.role-avatar-image')).toBeNull();
    expect(root.getAttribute('data-has-image')).toBeNull();
    expect(view.getByText('晴')).toBeTruthy();
  });

  it('拒绝非法外链与危险协议，sm 尺寸默认不叠框且支持显式覆盖', async () => {
    const view = render(
      <AccountRoleAvatar
        name="为砚"
        avatarUrl="https://evil.example.com/a.png"
        frameUrl="/assets/cosmetics/frame-201.png"
        size="sm"
      />,
    );
    expect(view.container.querySelector('.role-avatar-image')).toBeNull();
    expect(view.container.querySelector('.role-avatar-frame')).toBeNull();
    view.rerender(
      <AccountRoleAvatar
        name="为砚"
        avatarUrl="javascript:alert(1)"
        frameUrl="/assets/cosmetics/frame-201.png"
        size="sm"
        showFrame
      />,
    );
    expect(view.container.querySelector('.role-avatar-image')).toBeNull();
    await waitFor(() =>
      expect(view.container.querySelector('.role-avatar-frame')?.getAttribute('src')).toBe(
        '/assets/cosmetics/frame-201.png',
      ),
    );
  });
});

describe('多页面接入公共角色头像', () => {
  it('AccountOverview 使用 md 头像与头像框，旧快照缺图时回退首字', async () => {
    const view = render(
      <AccountOverview
        data={{
          name: '晴明测试',
          level: 60,
          server_id: 10017,
          short_id: 8888,
          avatar_url: LOCAL_AVATAR,
          avatar_frame_id: 756,
          avatar_frame_item_id: 901756,
        }}
      />,
    );
    expect(view.container.querySelector('.role-avatar--md')).not.toBeNull();
    await waitFor(() => {
      expect(view.container.querySelector('.role-avatar-image')?.getAttribute('src')).toBe(
        LOCAL_AVATAR,
      );
      expect(view.container.querySelector('.role-avatar-frame')?.getAttribute('src')).toBe(
        '/assets/cosmetics/frame-901756.png',
      );
    });
    view.rerender(<AccountOverview data={{ name: '𠀀川', server_id: 10017, short_id: 1 }} />);
    expect(view.container.querySelector('.role-avatar-image')).toBeNull();
    expect(view.getByText('𠀀')).toBeTruthy();
  });

  it('AccountSwitcher / RoleSwitcher / ChoiceMenu 展示 sm 头像与自定义 leading', async () => {
    const selectAccount = vi.fn();
    const view = render(
      <div className="app-shell">
        <AccountSwitcher
          snapshots={{
            10: {
              name: '晴明测试',
              server_id: 10017,
              short_id: 101,
              avatar_url: LOCAL_AVATAR,
              avatar_frame_id: 201,
            },
            20: { name: '为弦', server_id: 10017, short_id: 102 },
          }}
          activePid={10}
          selectAccount={selectAccount}
          onReading={vi.fn()}
        />
      </div>,
    );
    const trigger = getChoiceTrigger('切换角色');
    await waitFor(() =>
      expect(trigger.querySelector('.role-avatar-image')?.getAttribute('src')).toBe(LOCAL_AVATAR),
    );
    expect(trigger.querySelector('.role-avatar-frame')).toBeNull();
    fireEvent.click(trigger);
    const second = screen.getByRole('option', { name: /为弦/ });
    expect(second.querySelector('.role-avatar--sm .role-avatar-initial')?.textContent).toBe('为');
    fireEvent.click(second);
    expect(selectAccount).toHaveBeenCalledWith(20);

    view.rerender(
      <RoleSwitcher
        options={[{ value: 'custom', label: '自定义项', leading: <span>徽</span> }]}
        value="custom"
        onChange={vi.fn()}
        onRead={vi.fn()}
      />,
    );
    expect(getChoiceTrigger('切换角色').textContent).toContain('徽');
    const choiceImg = <img className="choice-icon" src="/assets/shikigami/219.png" alt="" />;
    view.rerender(
      <ChoiceMenu
        ariaLabel="测试菜单"
        value="a"
        onChange={vi.fn()}
        options={[{ value: 'a', label: '式神项', leading: choiceImg }]}
      />,
    );
    expect(getChoiceTrigger('测试菜单').querySelector('.choice-icon')).not.toBeNull();
  });

  it('SingleRoleReadDialog 目标角色头展示 sm 头像', async () => {
    const target = { name: '晴明测试', server_id: 10017, short_id: 101, avatar_url: LOCAL_AVATAR };
    render(
      <SingleRoleReadDialog
        account={{
          readMode: 'preview',
          clients: [],
          snapshots: { 10: target },
          activePid: 10,
          data: target,
          status: {},
          progress: null,
          error: '',
          task: null,
          busy: false,
          scan: vi.fn().mockResolvedValue(true),
          read: vi.fn().mockResolvedValue(true),
        }}
        onClose={vi.fn()}
      />,
    );
    await waitFor(() => {
      const img = screen
        .getByRole('dialog')
        .querySelector('.single-role-target .role-avatar-image');
      expect(img?.getAttribute('src')).toBe(LOCAL_AVATAR);
    });
  });
});
