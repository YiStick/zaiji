/** @file 按用户提供的小八飞书攻略概括日常周常，完成状态仅为演示。 */
/** 虚构身份只在独立预览使用，不进入正式工作台。 */
interface PreviewRole {
  /** 预览编号、名称及区服。 */
  readonly id: string;
  readonly name: string;
  readonly server: string;
}

/** 虚构角色用于演示多账号切换。 */
export const previewRoles: readonly PreviewRole[] = [
  { id: 'sample-main', name: '朝月 · 示例主号', server: '相伴长情' },
  { id: 'sample-alt', name: '晴川 · 示例副号', server: '相伴长情' },
  { id: 'sample-new', name: '初雪 · 示例新号', server: '春樱共赏' },
];

/** 各虚构角色的初始勾选状态；切换角色时独立保留本页修改。 */
export const initialChecks: Record<string, readonly string[]> = {
  'sample-main': ['guild', 'realm', 'summon', 'friend', 'share', 'honor-shop', 'guild-shop'],
  'sample-alt': ['foster', 'guild', 'summon', 'friend', 'medal-shop'],
  'sample-new': [],
};
