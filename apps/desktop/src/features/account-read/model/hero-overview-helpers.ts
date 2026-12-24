/** @file 式神总览纯函数辅助：图鉴合并、上线倒序比较、技能解析、达摩统计与分组筛选。 */
import collaborations from '../../../shared/catalog/data/collaborations.json';
import profileCollectionAdditions from '../../../shared/catalog/data/profile-collection-additions.json';
import { shikigamiCatalog } from '../../../shared/catalog/shikigami-catalog';
import type { AccountSnapshot, DataRow } from '../../../shared/types/account-types';
import type { CharacterCatalogEntry } from '../../../shared/types/character-types';
import {
  GUIWU_UNLOCK_SIGN_DAYS,
  HERO_CATEGORY_META,
  type DarumaStatItem,
  type HeroOverviewCategory,
  type HeroOverviewDataState,
  type HeroOverviewSection,
} from './hero-overview-types';

/** 合并内置图鉴与档案新增式神，保证统计口径与档案卡全图鉴一致。 */
export const FULL_HERO_CATALOG: Readonly<Record<string, CharacterCatalogEntry>> = {
  ...profileCollectionAdditions,
  ...shikigamiCatalog,
};

/** 合法的常规图鉴稀有度集合。 */
const REGULAR_RARITIES: ReadonlySet<string> = new Set(['UR', 'SP', 'SSR', 'SR', 'R', 'N', '呱']);

/** 顶部达摩统计顺序（鬼武达摩仅在签到满 1500 天时展示）。 */
const DARUMA_ORDER: readonly { readonly heroId: string; readonly label: string }[] = [
  { heroId: '411', label: '御行达摩' },
  { heroId: '499', label: '鬼武达摩星级' },
  { heroId: '412', label: '奉为达摩' },
  { heroId: '413', label: '大吉达摩' },
  { heroId: '410', label: '招福达摩' },
];

/**
 * 将式神归入总览分类：联动优先独立，素材不进入图鉴分组。
 * @param heroId 式神类型编号。
 * @param rarity 式神稀有度。
 * @returns 归类结果；素材或未知稀有度返回 null。
 */
export function resolveHeroCategory(
  heroId: string,
  rarity: string | null | undefined,
): HeroOverviewCategory | null {
  if (Object.hasOwn(collaborations, heroId)) return '联动';
  if (rarity && REGULAR_RARITIES.has(rarity)) return rarity as HeroOverviewCategory;
  return null;
}

/**
 * 按正式上线日期倒序比较两位式神；日期相同按编号倒序，日期未知排在末尾。
 * @param a 前一项。
 * @param b 后一项。
 * @returns 排序比较值。
 */
export function compareHeroReleaseDesc(
  a: { readonly heroId: string; readonly releaseDate: string | null },
  b: { readonly heroId: string; readonly releaseDate: string | null },
): number {
  const dateDiff = (b.releaseDate ?? '').localeCompare(a.releaseDate ?? '');
  if (dateDiff !== 0) return dateDiff;
  return String(b.heroId).localeCompare(String(a.heroId), 'zh-CN', { numeric: true });
}

/**
 * 从代表实例提取技能等级数组与诚实兜底文本。
 * @param skills 代表实例的技能记录。
 * @returns 技能等级、是否满技能及缺省文案。
 */
export function extractHeroSkillState(skills: unknown): {
  readonly skillLevels: readonly number[] | null;
  readonly skillsMaxed: boolean;
  readonly skillText: string | null;
} {
  if (!Array.isArray(skills)) {
    return { skillLevels: null, skillsMaxed: false, skillText: '技能未读取' };
  }
  const levels = skills
    .map((item) => {
      if (typeof item === 'number' && Number.isFinite(item) && item > 0) return item;
      if (item && typeof item === 'object' && 'level' in item) {
        const lv = Number((item as { level?: unknown }).level);
        return Number.isFinite(lv) && lv > 0 ? lv : null;
      }
      return null;
    })
    .filter((lv): lv is number => lv !== null);
  if (levels.length === 0) {
    return { skillLevels: null, skillsMaxed: false, skillText: '无技能记录' };
  }
  return {
    skillLevels: levels,
    skillsMaxed: levels.every((lv) => lv >= 5),
    skillText: null,
  };
}

/**
 * 构造顶部达摩统计项；签到满 1500 天才展示鬼武达摩星级与本轮签到天数。
 * @param snapshot 当前角色快照。
 * @param rowById 按编号索引的式神汇总行。
 * @param heroesState 式神列表读取状态。
 * @returns 顶部达摩统计数组。
 */
export function buildDarumaStats(
  snapshot: AccountSnapshot,
  rowById: ReadonlyMap<string, DataRow>,
  heroesState: HeroOverviewDataState,
): readonly DarumaStatItem[] {
  const showGuiwu =
    typeof snapshot.signTotal === 'number' &&
    Number.isFinite(snapshot.signTotal) &&
    snapshot.signTotal >= GUIWU_UNLOCK_SIGN_DAYS;
  const items: DarumaStatItem[] = [];
  for (const def of DARUMA_ORDER) {
    if (def.heroId === '499' && !showGuiwu) continue;
    const avatar = FULL_HERO_CATALOG[def.heroId]?.avatar ?? null;
    const row = rowById.get(def.heroId);
    if (heroesState !== 'ready') {
      items.push({
        heroId: def.heroId,
        label: def.label,
        avatar,
        valueText: heroesState === 'failed' ? '读取失败' : '未读取',
        detailText: null,
        available: false,
      });
      continue;
    }
    const count = typeof row?.count === 'number' && Number.isFinite(row.count) ? row.count : 0;
    if (def.heroId === '499') {
      const star =
        typeof row?.star === 'number' && Number.isInteger(row.star) && row.star > 0
          ? row.star
          : null;
      const days = row?.guiwuSignDays;
      const detailText =
        count > 0 && typeof days === 'number' && Number.isInteger(days) && days >= 0 && days < 365
          ? `本轮 ${days}/365天`
          : null;
      items.push({
        heroId: def.heroId,
        label: def.label,
        avatar,
        valueText: count === 0 ? '未持有' : star !== null ? `${star}★` : '未知',
        detailText,
        available: count > 0 && star !== null,
      });
      continue;
    }
    items.push({
      heroId: def.heroId,
      label: def.label,
      avatar,
      valueText: count.toLocaleString('zh-CN'),
      detailText: null,
      available: true,
    });
  }
  return items;
}

/**
 * 按激活的顶部稀有度统计与关键字筛选下方式神分组。
 * @param sections 全量持有式神分组。
 * @param activeCategory 选中的分类；为空表示显示全部分组。
 * @param query 搜索关键字（匹配式神名、编号或分组名）。
 * @returns 筛选后的非空式神分组列表。
 */
export function filterHeroSections(
  sections: readonly HeroOverviewSection[],
  activeCategory: HeroOverviewCategory | null,
  query?: string,
): readonly HeroOverviewSection[] {
  const keyword = (query ?? '').trim().toLowerCase();
  const result: HeroOverviewSection[] = [];
  for (const section of sections) {
    if (activeCategory && section.category !== activeCategory) continue;
    const categoryMatched =
      keyword !== '' &&
      (section.title.toLowerCase().includes(keyword) ||
        HERO_CATEGORY_META[section.category].label.toLowerCase().includes(keyword));
    const items =
      keyword === '' || categoryMatched
        ? section.items
        : section.items.filter(
            (item) =>
              item.name.toLowerCase().includes(keyword) ||
              item.heroId.toLowerCase().includes(keyword),
          );
    if (items.length === 0) continue;
    result.push({ ...section, items });
  }
  return result;
}
