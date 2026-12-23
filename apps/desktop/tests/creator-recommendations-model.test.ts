/** @file 验证博主推荐静态数据合规性、搜索编码、筛选排序规则与本地收藏服务降级行为。 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as catalog from '../src/features/creator-recommendations/model/creator-catalog';
import * as filter from '../src/features/creator-recommendations/model/creator-filter';
import * as favorites from '../src/features/creator-recommendations/services/creator-favorites';

/** 按唯一标识索引全表，供数据红线与工具函数用例复用。 */
const creatorsById = new Map(catalog.ALL_CREATORS.map((item) => [item.id, item]));

/** 已核实 4 处 UID 纠偏断言表。 */
const UID_CORRECTIONS = [
  ['gehaichenglu', 'bilibili', 'https://space.bilibili.com/309435'],
  ['yys-wenwen', 'weibo', 'https://weibo.com/u/1691328027'],
  ['prince-banqi', 'weibo', 'https://weibo.com/u/5400553035'],
  ['suiqu-xiaoqianmo', 'weibo', 'https://weibo.com/u/7743023317'],
] as const;

/** 客户端内联动跳转目标断言表。 */
const REPO_LINK_TARGETS = [
  ['yys-fanghan', 'soul-discard'],
  ['douyin-diaoge', 'soul-discard'],
  ['yesheng-kun', 'soul-discard'],
  ['dashen-2023', 'lineup-recommendations'],
  ['chachaer', 'lineup-recommendations'],
  ['juzhenboshi', 'lineup-recommendations'],
  ['liushahedi', 'lineup-recommendations'],
] as const;

/** 构建受控内存 Storage 替身，覆盖正常读写与清理路径。@returns 满足 Storage 契约的实例。 */
function createMemoryStorage(): Storage {
  /** store 以键值映射模拟浏览器 localStorage。 */
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => [...store.keys()][index] ?? null,
    removeItem: (key: string) => void store.delete(key),
    setItem: (key: string, value: string) => void store.set(key, value),
  };
}

afterEach(() => {
  favorites.clearCreatorFavorites();
  vi.unstubAllGlobals();
});

describe('博主推荐静态数据与核验红线', () => {
  it('收录 44 位唯一博主、排除已移除/误合并条目，并满足域名与 4 处 UID 纠偏约束', () => {
    const all = catalog.ALL_CREATORS;
    expect(all).toHaveLength(44);
    expect(creatorsById.size).toBe(44);
    const serialized = JSON.stringify(all);
    for (const banned of ['小琨爱小蛊', '招财日记', '老王道馆']) {
      expect(serialized).not.toContain(banned);
    }
    expect(creatorsById.has('zhaocai-riji')).toBe(false);
    expect(creatorsById.get('xiaodian-wanger')).toMatchObject({
      name: '小店王二',
      primaryCategory: 'pvp',
      secondaryCategories: ['pve'],
      platforms: { bilibili: { status: 'verified', url: 'https://space.bilibili.com/14238585' } },
    });
    expect(Object.keys(catalog.CREATOR_CATEGORY_META)).toEqual(['pve', 'pvp', 'guild']);
    for (const creator of all) {
      for (const platform of catalog.CREATOR_PLATFORMS) {
        const entry = creator.platforms[platform];
        if (!entry) continue;
        expect(entry.handle.trim().length).toBeGreaterThan(0);
        if (entry.status === 'verified') {
          const parsed = new URL(entry.url);
          expect(parsed.protocol).toBe('https:');
          expect(catalog.CREATOR_PLATFORM_META[platform].verifiedHosts).toContain(parsed.hostname);
        } else {
          expect('url' in entry).toBe(false);
        }
      }
      for (const extra of creator.extraLinks ?? []) {
        expect(new URL(extra.url).protocol).toBe('https:');
      }
    }
    for (const [id, platform, url] of UID_CORRECTIONS) {
      expect(creatorsById.get(id)?.platforms[platform]).toMatchObject({ status: 'verified', url });
    }
    for (const [id, section] of REPO_LINK_TARGETS) {
      expect(creatorsById.get(id)?.repoLinks?.[0]?.section).toBe(section);
    }
    expect(creatorsById.get('zaixia-xiaojian')?.communityNote).toBeTruthy();
  });

  it('站内搜索 URL 编码与平台搜索词提取正确', () => {
    /** raw 包含空白与特殊字符，核验四平台编码结果与搜索词回退逻辑。 */
    const raw = '  阿马兒丶 & 阴阳师#1  ';
    const q = encodeURIComponent(raw.trim());
    const expectedUrls = {
      bilibili: `https://search.bilibili.com/upuser?keyword=${q}`,
      douyin: `https://www.douyin.com/search/${q}?type=user`,
      xiaohongshu: `https://www.xiaohongshu.com/search_result?keyword=${q}`,
      weibo: `https://s.weibo.com/user?q=${q}`,
    };
    for (const platform of catalog.CREATOR_PLATFORMS) {
      expect(catalog.buildPlatformSearchUrl(platform, raw)).toBe(expectedUrls[platform]);
    }
    for (const [id, platform, keyword] of [
      ['mico-linmusen', 'douyin', 'Mico林木森'],
      ['xuqinglin', 'bilibili', '徐清林'],
      ['mianlingqimiao', 'bilibili', '面灵气喵'],
    ] as const) {
      expect(catalog.getPlatformSearchKeyword(creatorsById.get(id)!, platform)).toBe(keyword);
    }
  });
});

describe('博主推荐筛选、跨赛道、排序与动态计数', () => {
  it('支持主攻开关、平台、热词、关键词、收藏过滤及排序和动态计数', () => {
    const all = catalog.ALL_CREATORS;
    const base = filter.DEFAULT_CREATOR_FILTERS;
    expect(filter.filterCreators(all, base)).toHaveLength(44);
    /** pvpAll 含跨赛道兼做斗技的博主，pvpPrimary 仅保留 14 位主攻斗技博主。 */
    const pvpAll = filter.filterCreators(all, { ...base, category: 'pvp' });
    const pvpPrimary = filter.filterCreators(all, { ...base, category: 'pvp', primaryOnly: true });
    expect(pvpPrimary).toHaveLength(14);
    expect(pvpAll.length).toBeGreaterThan(14);
    expect(pvpAll.some((item) => item.id === 'gehaichenglu')).toBe(true);
    expect(pvpPrimary.some((item) => item.id === 'gehaichenglu')).toBe(false);
    expect(filter.creatorMatchesCategory(all[0], 'all', true)).toBe(true);
    for (const scene of catalog.CREATOR_HOT_SCENES) {
      expect(filter.filterCreators(all, { ...base, scene }).length).toBeGreaterThan(0);
    }
    const queryIds = filter
      .filterCreators(all, { ...base, query: '式神百科 葛吞' })
      .map((i) => i.id);
    expect(queryIds).toEqual(['xiaodian-wanger']);
    const favs = new Set(['liushahedi', 'yuxiaobai']);
    expect(
      filter.filterCreators(all, { ...base, favoritesOnly: true }, favs).map((i) => i.id),
    ).toEqual(['yuxiaobai', 'liushahedi']);
    const byLinks = filter.filterCreators(all, { ...base, sort: 'verified-links' });
    expect(filter.countVerifiedPlatforms(byLinks[0])).toBe(3);
    expect(filter.countVerifiedPlatforms(byLinks[byLinks.length - 1])).toBe(0);
    const byFavs = filter.filterCreators(all, { ...base, sort: 'favorites-first' }, favs);
    expect(byFavs.slice(0, 2).map((i) => i.id)).toEqual(['yuxiaobai', 'liushahedi']);
    expect(filter.countCreatorsByCategory(all, { ...base, primaryOnly: true })).toEqual({
      all: 44,
      pve: 20,
      pvp: 14,
      guild: 10,
    });
    expect(
      filter.countCreatorsByCategory(
        all,
        { ...base, platform: 'bilibili', favoritesOnly: true },
        favs,
      ),
    ).toEqual({ all: 2, pve: 0, pvp: 1, guild: 1 });
    expect(
      filter.countCreatorsByPlatform(
        all,
        { ...base, category: 'guild', primaryOnly: true, favoritesOnly: true },
        favs,
      ),
    ).toMatchObject({ all: 1, bilibili: 1, weibo: 0 });
  });
});

describe('本地收藏服务持久化与异常降级', () => {
  it('覆盖正常持久化、去重清理、损坏恢复及存储缺失/抛错降级分支', () => {
    const key = favorites.CREATOR_FAVORITES_STORAGE_KEY;
    const storage = createMemoryStorage();
    vi.stubGlobal('localStorage', storage);
    expect([...favorites.loadCreatorFavorites()]).toEqual([]);
    expect([...favorites.toggleCreatorFavorite('  ')]).toEqual([]);
    expect([...favorites.toggleCreatorFavorite('shujiang')]).toEqual(['shujiang']);
    expect(favorites.isCreatorFavorite('shujiang')).toBe(true);
    expect(JSON.parse(storage.getItem(key) ?? '[]')).toEqual(['shujiang']);
    expect([...favorites.toggleCreatorFavorite('shujiang')]).toEqual([]);
    expect([
      ...favorites.saveCreatorFavorites(['xuqinglin', ' ', 'xuqinglin', 'liushahedi']),
    ]).toEqual(['xuqinglin', 'liushahedi']);
    for (const raw of ['{broken', JSON.stringify({ notArray: true })]) {
      favorites.clearCreatorFavorites();
      storage.setItem(key, raw);
      expect([...favorites.loadCreatorFavorites()]).toEqual([]);
    }
    favorites.clearCreatorFavorites();
    storage.setItem(key, JSON.stringify(['a', 123, '  ', 'b']));
    expect([...favorites.loadCreatorFavorites()]).toEqual(['a', 'b']);
    favorites.clearCreatorFavorites();
    vi.stubGlobal('localStorage', undefined);
    expect([...favorites.toggleCreatorFavorite('dashen-2023')]).toEqual(['dashen-2023']);
    expect([...favorites.loadCreatorFavorites()]).toEqual(['dashen-2023']);
    favorites.clearCreatorFavorites();
    const fail = () => {
      throw new Error('denied');
    };
    vi.stubGlobal('localStorage', { getItem: fail, setItem: fail, removeItem: fail });
    expect([...favorites.loadCreatorFavorites()]).toEqual([]);
    expect([...favorites.saveCreatorFavorites(['gehaichenglu'])]).toEqual(['gehaichenglu']);
    expect(() => favorites.clearCreatorFavorites()).not.toThrow();
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: fail });
    expect([...favorites.loadCreatorFavorites()]).toEqual([]);
    expect([...favorites.toggleCreatorFavorite('shujiang')]).toEqual(['shujiang']);
  });
});
