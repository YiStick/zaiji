/** @file 内置高频阴阳师漫展、线下活动展馆与热门城市地标 WGS84 坐标库，支持别名与展馆前缀秒命中。 */

/** 一条内置展馆或城市地标记录（WGS84 十进制度数）。 */
export interface LbsLandmarkEntry {
  /** 标准地标名称。 */
  readonly name: string;
  /** 纬度。 */
  readonly lat: number;
  /** 经度。 */
  readonly lng: number;
  /** 公告常用简称、别名或展馆别称。 */
  readonly aliases?: readonly string[];
}

/** 高频漫展、线下联动展馆及城市地标 WGS84 坐标表。 */
const LBS_LANDMARKS: readonly LbsLandmarkEntry[] = [
  {
    name: '上海新国际博览中心',
    lat: 31.2099,
    lng: 121.5646,
    aliases: ['新国际博览中心', '上海新国际', 'SNIEC'],
  },
  {
    name: '国家会展中心（上海）',
    lat: 31.1886,
    lng: 121.3005,
    aliases: ['上海国家会展中心', '国家会展中心', '上海国展', '四叶草'],
  },
  { name: '上海世博展览馆', lat: 31.1856, lng: 121.4883, aliases: ['世博展览馆'] },
  { name: '上海人民广场', lat: 31.2304, lng: 121.4737, aliases: ['上海·人民广场', '人民广场'] },
  { name: '上海五角场', lat: 31.3017, lng: 121.5149, aliases: ['上海·五角场', '五角场'] },
  { name: '杭州天目里', lat: 30.2643, lng: 120.0958, aliases: ['天目里'] },
  { name: '杭州国际博览中心', lat: 30.2323, lng: 120.2336, aliases: ['杭州国博', '杭州奥体国博'] },
  { name: '杭州大会展中心', lat: 30.2071, lng: 120.4368, aliases: ['杭州大会展'] },
  { name: '杭州武林广场', lat: 30.2741, lng: 120.1551, aliases: ['杭州·武林广场', '武林广场'] },
  {
    name: '广州保利世贸博览馆',
    lat: 23.0998,
    lng: 113.3627,
    aliases: ['保利世贸博览馆', '广州保利世贸', '保利世贸'],
  },
  {
    name: '广交会展馆',
    lat: 23.1031,
    lng: 113.3563,
    aliases: ['广州广交会展馆', '琶洲展馆', '中国进出口商品交易会展馆'],
  },
  { name: '广州塔', lat: 23.1065, lng: 113.3245, aliases: ['小蛮腰'] },
  { name: '广州天河城', lat: 23.1325, lng: 113.327, aliases: ['广州·天河城', '天河城'] },
  { name: '北京国家会议中心', lat: 40.0029, lng: 116.3897, aliases: ['国家会议中心'] },
  {
    name: '中国国际展览中心',
    lat: 40.0752,
    lng: 116.5515,
    aliases: ['北京中国国际展览中心', '北京新国展', '顺义新国展'],
  },
  { name: '北京三里屯', lat: 39.9334, lng: 116.4547, aliases: ['北京·三里屯', '三里屯'] },
  {
    name: '中国西部国际博览城',
    lat: 30.4152,
    lng: 104.0753,
    aliases: ['成都西博城', '成都中国西部国际博览城', '西部国际博览城', '西博城'],
  },
  {
    name: '成都世纪城新国际会展中心',
    lat: 30.5565,
    lng: 104.0736,
    aliases: ['成都世纪城', '世纪城新国际会展中心'],
  },
  { name: '成都春熙路', lat: 30.657, lng: 104.0817, aliases: ['成都·春熙路', '春熙路'] },
  { name: '武汉国际博览中心', lat: 30.5067, lng: 114.2369, aliases: ['武汉国博'] },
  { name: '武汉国际会展中心', lat: 30.5806, lng: 114.2673, aliases: ['武汉会展中心'] },
  { name: '南京国际博览中心', lat: 31.9999, lng: 118.7197, aliases: ['南京国博', '河西国博'] },
  { name: '南京国际展览中心', lat: 32.0752, lng: 118.8147, aliases: ['南京国展', '新庄国展'] },
  { name: '深圳会展中心', lat: 22.5312, lng: 114.0598, aliases: ['深圳福田会展中心', '深圳会展'] },
  { name: '深圳国际会展中心', lat: 22.7003, lng: 113.7675, aliases: ['深圳宝安国际会展中心'] },
  { name: '重庆国际博览中心', lat: 29.7186, lng: 106.5446, aliases: ['重庆国博', '悦来国博'] },
  { name: '西安国际会展中心', lat: 34.3168, lng: 109.0512, aliases: ['西安国展'] },
  { name: '长沙国际会展中心', lat: 28.1494, lng: 113.0953, aliases: ['长沙国展'] },
  { name: '苏州国际博览中心', lat: 31.3263, lng: 120.7069, aliases: ['苏州国博'] },
];

/** 归一化地标名称用于精确与别名匹配（去掉空格、间隔号和括号）。 */
function normalizeLandmark(text: string): string {
  return text.replace(/[\s·•()（）\-—_]+/g, '').toLowerCase();
}

const exactIndex = new Map<string, { readonly lat: number; readonly lng: number }>();
const normalizedTokens: ReadonlyArray<{
  readonly token: string;
  readonly coords: { readonly lat: number; readonly lng: number };
}> = (() => {
  const tokens: { token: string; coords: { readonly lat: number; readonly lng: number } }[] = [];
  for (const entry of LBS_LANDMARKS) {
    const coords = { lat: entry.lat, lng: entry.lng } as const;
    for (const key of [entry.name, ...(entry.aliases ?? [])]) {
      const normalized = normalizeLandmark(key);
      if (!normalized) continue;
      exactIndex.set(normalized, coords);
      tokens.push({ token: normalized, coords });
    }
  }
  return tokens.sort((a, b) => b.token.length - a.token.length);
})();

/**
 * 在内置高频展馆/地标库中查找 WGS84 坐标（优先精确与别名匹配，其次按最长展馆名包含匹配）。
 * @param name 公告提取的地标或展馆名。
 * @returns 坐标对象；未收录时返回 null。
 */
export function lookupLbsLandmark(
  name: string,
): { readonly lat: number; readonly lng: number } | null {
  const key = normalizeLandmark(name);
  if (!key) return null;
  const direct = exactIndex.get(key);
  if (direct) return direct;
  for (const item of normalizedTokens) {
    if (item.token.length >= 3 && key.includes(item.token)) return item.coords;
  }
  return null;
}
