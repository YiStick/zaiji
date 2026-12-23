/** @file 声明客户端主题与其参考式神，供设置页面及持久化共用。 */

/** themes 是可选主题的稳定编号、名称与配色说明。 */
export const themes = [
  {
    id: 'dream',
    name: '笼梦绯影',
    hero: '笼梦祸津神',
    description: '霜白 · 绯红 · 靛紫 · 冰青',
    colors: ['#bd1658', '#302348', '#fbfaff', '#91e1ea'],
  },
  {
    id: 'phoenix',
    name: '凤羽鎏光',
    hero: '百羽凤凰火',
    description: '赤羽 · 流金 · 暖杏',
    colors: ['#ab4b23', '#c57b16', '#ffdec5', '#e4ae45'],
  },
  {
    id: 'fox',
    name: '梦山雪影',
    hero: '梦山白藏主',
    description: '苍蓝 · 青玉 · 雪紫',
    colors: ['#286c98', '#278981', '#cdeef2', '#8b72b3'],
  },
] as const;

/** ThemeId 是客户端支持保存和加载的主题编号。 */
export type ThemeId = (typeof themes)[number]['id'];

/**
 * 验证保存的主题编号；无效或旧配置回退到笼梦主题。
 * @param value 待读取的外部配置值。
 * @returns 可用的主题编号。
 */
export function resolveTheme(value: string | null): ThemeId {
  return themes.find((theme) => theme.id === value)?.id ?? 'dream';
}
