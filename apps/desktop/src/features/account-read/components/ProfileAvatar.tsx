/** @file 角色档案卡头像包装组件，复用公共角色头像并自动映射当前头像框。 */
import { AccountRoleAvatar } from '@zaiji/game-assets';
import { resolveRoleAvatarFrameUrl } from '../../../shared/identity/role-avatar';
import type { AccountSnapshot } from '../../../shared/types/account-types';

/** 档案头像接收角色名称、受限头像地址与可选头像框编号。 */
type ProfileAvatarProps = Pick<
  AccountSnapshot,
  'name' | 'avatar_url' | 'avatar_frame_id' | 'avatar_frame_item_id'
>;

/**
 * 渲染数据档案卡片的大尺寸角色头像与当前佩戴头像框。
 * @param props 角色名称、头像地址与头像框编号字段。
 * @returns 复用公共逻辑的角色头像节点。
 */
export function ProfileAvatar({
  name,
  avatar_url,
  avatar_frame_id,
  avatar_frame_item_id,
}: ProfileAvatarProps) {
  /** frameUrl 按外观图鉴解析当前佩戴的本地头像框，无匹配时返回空。 */
  const frameUrl = resolveRoleAvatarFrameUrl({ avatar_frame_id, avatar_frame_item_id });
  return (
    <AccountRoleAvatar
      name={name}
      avatarUrl={avatar_url}
      frameUrl={frameUrl}
      size="lg"
      className="profile-seal-avatar"
    />
  );
}
