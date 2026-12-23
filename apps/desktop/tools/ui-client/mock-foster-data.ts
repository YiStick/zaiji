/** @file 无头浏览器门禁专用脱敏纸人手札寄养记录样例。 */

/** 构造我的寄养记录与好友寄养记录样例载荷。 */
export function createSampleFosterRecords(full: boolean): Record<string, unknown> {
  if (!full) {
    return { my_records: [], friend_records: [] };
  }
  return {
    my_records: [
      {
        uid: 'mock-f1',
        name: '示例亲友甲',
        level: 60,
        timestamp: 1796650000,
        card_item_id: 200036,
        card_name: '太鼓',
        card_star: 6,
        jade: 67,
      },
    ],
    friend_records: [
      {
        uid: 'mock-f2',
        name: '示例亲友乙',
        level: 60,
        timestamp: 1796640000,
        card_item_id: 200026,
        card_name: '斗鱼',
        card_star: 6,
      },
    ],
  };
}
