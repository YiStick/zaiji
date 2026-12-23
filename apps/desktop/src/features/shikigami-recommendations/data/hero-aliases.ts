/**
 * @file 阵容原稿简称与图鉴规范名称的显式映射，及用于搜索匹配的反向别名索引。
 */

/** 阵容推荐原稿中的 SP 简称与常用简称到图鉴规范名称的映射表。 */
export const SHIKIGAMI_HERO_ALIASES: Readonly<Record<string, string>> = {
  SP三尾狐: '本真三尾狐',
  SP不见岳: '云间不见岳',
  SP云外镜: '禅心云外镜',
  SP凤凰: '百羽凤凰火',
  SP千姬: '鲸汐千姬',
  SP吞: '鬼王酒吞童子',
  SP吸血姬: '蚀月吸血姬',
  SP惠比寿: '晨晖惠比寿',
  SP桃花: '灼华桃花妖',
  SP桃花妖: '灼华桃花妖',
  SP玉藻前: '烬天玉藻前',
  SP白藏主: '梦山白藏主',
  SP紧那罗: '瑶音紧那罗',
  SP缘结神: '纺愿缘结神',
  SP花鸟: '绘世花鸟卷',
  SP茨木: '炼狱茨木童子',
  SP茶几: '时曜泷夜叉姬',
  SP荒川: '骁浪荒川之主',
  SP莹草: '渺念萤草',
  SP神蛇: '神堕八岐大蛇',
  SP祸: '笼梦祸津神',
  SP祸津神: '笼梦祸津神',
  SP蛇: '神堕八岐大蛇',
  SP蝴蝶精: '梦引蝴蝶精',
  SP辉夜: '因幡辉夜姬',
  SP辉夜姬: '因幡辉夜姬',
  SP追月: '流光追月神',
  SP追月神: '流光追月神',
  SP铃鹿: '龙吟铃鹿御前',
  SP天狗: '少羽大天狗',
  SR桃花: '桃花妖',
  SSR大蛇: '八岐大蛇',
  丑女: '丑时之女',
  初音: '初音未来',
  夏目: '夏目&猫老师',
  妖琴: '妖琴师',
  孔雀: '孔雀明王',
  小樱: '木之本樱',
  座敷: '座敷童子',
  祢豆子: '灶门祢豆子',
  茨木: '茨木童子',
  须佐: '须佐之男',
  大蛇: '八岐大蛇',
};

/** 反向别名表，将规范式神名映射到玩家常搜索的简称列表。 */
const aliasesByCanonicalName = new Map<string, string[]>();
for (const [alias, canonical] of Object.entries(SHIKIGAMI_HERO_ALIASES)) {
  /** list 为同一规范名下登记的全部简称集合。 */
  const list = aliasesByCanonicalName.get(canonical) ?? [];
  list.push(alias);
  aliasesByCanonicalName.set(canonical, list);
}

/**
 * 将原稿成员简称规范化为图鉴名称。
 * @param rawName 原稿成员文本片段。
 * @returns 命中简称表时返回规范名，否则返回统一 SP 前缀大小写后的原文。
 */
export function resolveCanonicalHeroName(rawName: string): string {
  /** normalized 仅统一首部 sp 大小写并去除首尾空白。 */
  const normalized = rawName.trim().replace(/^sp/i, 'SP');
  return SHIKIGAMI_HERO_ALIASES[normalized] ?? normalized;
}

/**
 * 获取规范式神名对应的常用搜索简称列表。
 * @param canonicalName 图鉴规范中文名称。
 * @returns 登记过的简称数组，无简称时返回空数组。
 */
export function getHeroSearchAliases(canonicalName: string): readonly string[] {
  return aliasesByCanonicalName.get(canonicalName) ?? [];
}
