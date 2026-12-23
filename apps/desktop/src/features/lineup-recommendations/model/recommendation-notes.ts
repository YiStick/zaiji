/** @file 统一清理注意事项中的参考网址，卡片与详情共享同一份可见原文。 */

/** 获取可显示的注意事项。@param notes 原稿说明。@returns 去除网址和首尾空白的说明，不扩写技能简称。 */
export function recommendationNotes(notes: string): string {
  return notes.replace(/https?:\/\/\S+/g, '').trim();
}
