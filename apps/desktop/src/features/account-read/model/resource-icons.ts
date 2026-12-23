/** @file 将盘点资源名称对应到从用户截图提取的图标。 */
const resourceIcons: Record<string, string> = {
  金币: 'coin',
  勾玉: 'jade',
  魂玉: 's-jade',
  荣誉: 'honor',
  勋章: 'medal',
  功勋: 'contrib',
  体力: 'energy',
  樱饼: 'sakura-cake',
  突破券: 'realm-pass',
  御灵券: 'totem-pass',
  御灵境之钥: 'totem-pass',
  百鬼夜行门票: 'night-parade',
  式神挑战券: 'challenge-pass',
  贪念之卷: 'greed-scroll',
  嗔念之卷: 'anger-scroll',
  痴念之卷: 'delusion-scroll',
  破碎的符咒: 'broken-amulet',
  神秘的符咒: 'mystery-amulet',
  '神秘的符咒·限时': 'mystery-amulet-timed',
  现世符咒: 'ar-amulet',
  祈愿: 'guild-wish',
  友情点: 'friend-point',
  魅力值: 'charm',
  未收录SSR券: 'ssr-ticket',
  未收录SP券: 'sp-ticket',
  '未收录SSR/SP券': 'ssr-sp-ticket',
  随机SSR召唤券: 'ssr-random-ticket',
  御札: 'ofuda',
  金御札: 'gold-ofuda',
  八岐大蛇鳞片: 'scale',
  大蛇的逆鳞: 'reverse-scale',
  逆鳞: 'reverse-scale',
  逢魔之魂: 'demon-soul',
  被遗忘的绘本: 'picture-book',
  皮肤券: 'skin-token',
  SP皮肤券: 'sp-skin-token',
  典藏礼券: 'diancang-voucher',
  红蓝应援券: 'support-ticket',
  金花礼券: 'gold-ticket',
  折扇双券: 'fan-ticket',
  百物式盘: 'hunling-shipan-1',
  千咒式盘: 'hunling-shipan-2',
  万象式盘: 'hunling-shipan-3',
  鸣契石: 'hunling-mingqishi',
  契忆: 'hunling-qiyi',
  '玉藻前·墨雨胧山兑换券': 'skin-exchange-1',
  '空相面灵气·砚隐千面兑换券': 'skin-exchange-2',
  '匣中少女·巧偶谜匣兑换券': 'skin-exchange-3',
  '业火轮·低级': 'awaken-400001',
  '业火轮·中级': 'awaken-400002',
  '业火轮·高级': 'awaken-400003',
  '风转符·低级': 'awaken-400004',
  '风转符·中级': 'awaken-400005',
  '风转符·高级': 'awaken-400006',
  '水灵鲤·低级': 'awaken-400007',
  '水灵鲤·中级': 'awaken-400008',
  '水灵鲤·高级': 'awaken-400009',
  '天雷鼓·低级': 'awaken-400010',
  '天雷鼓·中级': 'awaken-400011',
  '天雷鼓·高级': 'awaken-400012',
};

/**
 * 获取资源对应的本地图标。
 * @param name 盘点中展示的资源名称。
 * @returns 图标路径；没有素材时返回空值。
 */
export function resourceIcon(name: string): string | undefined {
  /** file 是与名称对应的素材文件名。 */
  const file = resourceIcons[name];
  return file ? `/assets/resources/${file}.png` : undefined;
}
