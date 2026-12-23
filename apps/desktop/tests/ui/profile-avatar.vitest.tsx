/** @file 核对档案头像加载、受限本地协议、头像框叠层、首字回退及切换角色恢复加载。 */
import { fireEvent, render, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';
import { ProfileAvatar } from '../../src/features/account-read/components/ProfileAvatar';

/** 本地头像缓存协议样例。 */
const LOCAL_CACHED_AVATAR =
  'http://avatar.localhost/fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210.webp';

it('使用快照的本地头像与头像框，缺图或加载失败时显示角色名首字', async () => {
  /** view 先验证旧档案，并使用扩展汉字检查完整首字。 */
  const view = render(<ProfileAvatar name="𠀀景" />);
  expect(view.queryByAltText('')).toBeNull();
  expect(view.getByText('𠀀')).toBeTruthy();

  view.rerender(<ProfileAvatar name="晨星" avatar_url="/assets/roles/10.png" />);
  await waitFor(() =>
    expect(view.getByAltText('').getAttribute('src')).toBe('/assets/roles/10.png'),
  );
  fireEvent.error(view.getByAltText(''));
  expect(view.queryByAltText('')).toBeNull();
  expect(view.getByText('晨')).toBeTruthy();

  view.rerender(
    <ProfileAvatar
      name="晴川"
      avatar_url={LOCAL_CACHED_AVATAR}
      avatar_frame_id={756}
      avatar_frame_item_id={901756}
    />,
  );
  await waitFor(() => {
    expect(view.container.querySelector('.role-avatar-image')?.getAttribute('src')).toBe(
      LOCAL_CACHED_AVATAR,
    );
    expect(view.container.querySelector('.role-avatar-frame')?.getAttribute('src')).toBe(
      '/assets/cosmetics/frame-901756.png',
    );
  });
});
