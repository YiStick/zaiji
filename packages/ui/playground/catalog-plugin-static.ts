/** @file 预览站静态核实游戏原版素材清单（资源票券、结界卡、斗技与契灵及目录条目契约）。 */

/** 单个游戏资产展示条目契约。 */
export interface PlaygroundCatalogItem {
  readonly id: string;
  readonly name: string;
  readonly meta: string;
  readonly src: string;
  readonly sub?: string;
}

/** 单个游戏资产分类分组契约。 */
export interface PlaygroundCatalogGroup {
  readonly id: string;
  readonly label: string;
  readonly subFilters?: readonly string[];
  readonly items: readonly PlaygroundCatalogItem[];
}

/** 已核实 46 枚资源与票券原图映射表（不含独立成组的 12 枚觉醒材料）。 */
export const RESOURCE_ENTRIES: readonly (readonly [string, string])[] = [
  ["jade.png", "勾玉"],
  ["s-jade.png", "魂玉"],
  ["energy.png", "体力"],
  ["coin.png", "金币"],
  ["medal.png", "勋章"],
  ["contrib.png", "寮功勋"],
  ["guild-wish.png", "祈愿"],
  ["honor.png", "荣誉"],
  ["friend-point.png", "友情点"],
  ["charm.png", "魅力值"],
  ["sakura-cake.png", "樱饼"],
  ["ofuda.png", "御札"],
  ["gold-ofuda.png", "金御札"],
  ["mystery-amulet.png", "神秘的符咒"],
  ["mystery-amulet-timed.png", "神秘的符咒·限时"],
  ["broken-amulet.png", "破碎的符咒"],
  ["ar-amulet.png", "现世符咒"],
  ["ssr-ticket.png", "未收录SSR券"],
  ["sp-ticket.png", "未收录SP券"],
  ["ssr-sp-ticket.png", "未收录SSR/SP券"],
  ["ssr-random-ticket.png", "随机SSR召唤券"],
  ["realm-pass.png", "结界突破券"],
  ["totem-pass.png", "御灵境之钥"],
  ["night-parade.png", "百鬼夜行门票"],
  ["challenge-pass.png", "式神挑战券"],
  ["greed-scroll.png", "贪念之卷"],
  ["anger-scroll.png", "嗔念之卷"],
  ["delusion-scroll.png", "痴念之卷"],
  ["demon-soul.png", "逢魔之魂"],
  ["scale.png", "八岐大蛇鳞片"],
  ["reverse-scale.png", "大蛇的逆鳞"],
  ["picture-book.png", "被遗忘的绘本"],
  ["skin-token.png", "皮肤券"],
  ["sp-skin-token.png", "SP皮肤券"],
  ["diancang-voucher.png", "典藏礼券"],
  ["support-ticket.png", "红蓝应援券"],
  ["gold-ticket.png", "金花礼券"],
  ["fan-ticket.png", "折扇双券"],
  ["skin-exchange-1.png", "玉藻前兑换券"],
  ["skin-exchange-2.png", "空相面灵气兑换券"],
  ["skin-exchange-3.png", "匣中少女兑换券"],
  ["hunling-shipan-1.png", "百物式盘"],
  ["hunling-shipan-2.png", "千咒式盘"],
  ["hunling-shipan-3.png", "万象式盘"],
  ["hunling-mingqishi.png", "鸣契石"],
  ["hunling-qiyi.png", "契忆"],
];

/** 已核实 25 枚全星级结界卡原图清单（12 枚常规分星 + 13 枚特殊/活动卡）。 */
export const REALM_CARD_ENTRIES: readonly (readonly [
  string,
  string,
  string,
  string,
])[] = [
  ["200036.png", "太鼓 · 6★", "200036 · 6星原图", "6★ 阶"],
  ["200034.png", "太鼓 · 4~5★", "200034/35 · 中阶原图", "4~5★ 阶"],
  ["200031.png", "太鼓 · 1~3★", "200031~33 · 初阶原图", "1~3★ 阶"],
  ["200026.png", "斗鱼 · 6★", "200026 · 6星原图", "6★ 阶"],
  ["200024.png", "斗鱼 · 4~5★", "200024/25 · 中阶原图", "4~5★ 阶"],
  ["200021.png", "斗鱼 · 1~3★", "200021~23 · 初阶原图", "1~3★ 阶"],
  ["200016.png", "伞室内 · 6★", "200016 · 6星原图", "6★ 阶"],
  ["200014.png", "伞室内 · 4~5★", "200014/15 · 中阶原图", "4~5★ 阶"],
  ["200011.png", "伞室内 · 1~3★", "200011~13 · 初阶原图", "1~3★ 阶"],
  ["200006.png", "太阴符咒 · 6★", "200006 · 6星原图", "6★ 阶"],
  ["200004.png", "太阴符咒 · 4~5★", "200004/05 · 中阶原图", "4~5★ 阶"],
  ["200001.png", "太阴符咒 · 1~3★", "200001~03 · 初阶原图", "1~3★ 阶"],
  ["200501.png", "胧车", "200501.png · 全星通用", "特殊与活动卡"],
  ["200401.png", "鬼火烧", "200401.png · 全星通用", "特殊与活动卡"],
  ["200411.png", "葫芦酒", "200411.png · 全星通用", "特殊与活动卡"],
  ["200421.png", "口水蛙", "200421.png · 全星通用", "特殊与活动卡"],
  ["200431.png", "孟婆汤", "200431.png · 全星通用", "特殊与活动卡"],
  ["200441.png", "绵绵冰", "200441.png · 全星通用", "特殊与活动卡"],
  ["200451.png", "千年笛", "200451.png · 全星通用", "特殊与活动卡"],
  ["200461.png", "神乐铃", "200461.png · 全星通用", "特殊与活动卡"],
  ["200471.png", "天雷鼓", "200471.png · 全星通用", "特殊与活动卡"],
  ["200481.png", "阎琵琶", "200481.png · 全星通用", "特殊与活动卡"],
  ["200491.png", "炼妖琴", "200491.png · 全星通用", "特殊与活动卡"],
  ["200511.png", "食趣", "200511.png · 联动限定", "特殊与活动卡"],
  ["200526.png", "蜜意珍馐", "200526.png · 周年限定", "特殊与活动卡"],
];

/** 已核实 11 枚斗技段位与名士星级原图清单。 */
export const DUEL_RANK_ENTRIES: readonly (readonly [string, string])[] = [
  ["rank-1.png", "斗技一段"],
  ["rank-2.png", "斗技二段"],
  ["rank-3.png", "斗技三段"],
  ["rank-4.png", "斗技四段"],
  ["rank-5.png", "斗技五段"],
  ["rank-6.png", "斗技六段"],
  ["rank-7.png", "斗技七段"],
  ["rank-8.png", "斗技八段"],
  ["rank-9.png", "斗技九段"],
  ["score.png", "斗技积分"],
  ["stars.png", "名士星级"],
];

/** 已核实 8 枚契灵原图清单。 */
export const HUNLING_ENTRIES: readonly (readonly [string, string])[] = [
  ["100-game.png", "镇墓兽"],
  ["101-game.png", "火灵"],
  ["102-game.png", "茨球"],
  ["103-game.png", "小黑"],
  ["104-game.png", "针女"],
  ["105-game.png", "薙魂"],
  ["106-game.png", "月魔兔"],
  ["107-game.png", "狐火"],
];
