/**
 * @file 将式神实例按类型汇总，选择一只真实实例作为列表展示代表，并为未收录新式神保留归一化原生稀有度。
 */
import type {
  CharacterCatalogEntry,
  CharacterRecord,
  HeroSummary,
} from '../../shared/types/character-types';

/** 游戏内存原生整数稀有度编码映射（与官方面板采集器 `tools/hero-panels/generate.ts` 严格一致）。 */
const NATIVE_RARITY_BY_CODE: Readonly<Record<number, string>> = {
  1: 'N',
  2: 'R',
  3: 'SR',
  4: 'SSR',
  5: 'SP',
  6: 'UR',
};

const KNOWN_RARITY_LABELS = new Set(['UR', 'SP', 'SSR', 'SR', 'R', 'N', '呱', '素材']);

/** 将实例携带的原生整数或字符串稀有度归一化为标准品级文本；无法识别时返回 `null`。 */
export function normalizeNativeHeroRarity(raw: unknown): string | null {
  if (typeof raw === 'number' && Number.isInteger(raw)) {
    return NATIVE_RARITY_BY_CODE[raw] ?? null;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const upper = trimmed.toUpperCase();
    if (KNOWN_RARITY_LABELS.has(upper)) return upper;
    if (KNOWN_RARITY_LABELS.has(trimmed)) return trimmed;
    const asInt = Number(trimmed);
    if (Number.isInteger(asInt)) return NATIVE_RARITY_BY_CODE[asInt] ?? null;
  }
  return null;
}

/**
 * 汇总同类型式神并选择代表实例。
 * @param heroes 当前账号的式神实例。
 * @param catalog 按类型编号索引的式神资料。
 * @returns 按稀有度和上线日期排列的式神汇总。
 */
export function summarizeHeroes(
  heroes: CharacterRecord[],
  catalog: Record<string, CharacterCatalogEntry>,
): HeroSummary[] {
  const groups = new Map<string, CharacterRecord[]>();
  for (const hero of heroes) {
    const id = String(hero.heroId);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)?.push(hero);
  }
  const skillScore = (h: CharacterRecord): number =>
    Array.isArray(h.skills)
      ? h.skills.reduce((sum, skill) => sum + (Number(skill.level) || 0), 0)
      : -1;
  const ids = new Set([...Object.keys(catalog), ...groups.keys()]);
  const rarityOrder = new Map(
    ['UR', 'SP', 'SSR', 'SR', 'R', 'N', '呱', '素材'].map((rarity, index) => [rarity, index]),
  );
  return [...ids]
    .map((id) => {
      const copies = groups.get(id) || [];
      const representative = [...copies].sort(
        (a, b) =>
          skillScore(b) - skillScore(a) ||
          (Number(b.level) || 0) - (Number(a.level) || 0) ||
          (Number(b.star) || 0) - (Number(a.star) || 0),
      )[0];
      const info = catalog[id];
      return {
        ...representative,
        heroId: representative?.heroId ?? id,
        isCatalogEntry: Boolean(info),
        canonicalName: info?.name ?? representative?.name ?? `未知式神（ID ${id}）`,
        avatar: info?.avatar ?? null,
        referenceSkills: info?.referenceSkills ?? [],
        collected: copies.length ? '已收集' : '未收集',
        rarity: info?.rarity ?? normalizeNativeHeroRarity(representative?.rarity),
        releaseDate: info?.releaseDate ?? null,
        count: copies.length,
      };
    })
    .sort(
      (a, b) =>
        (rarityOrder.get(a.rarity ?? '') ?? rarityOrder.size) -
          (rarityOrder.get(b.rarity ?? '') ?? rarityOrder.size) ||
        (b.releaseDate ?? '').localeCompare(a.releaseDate ?? '') ||
        String(a.heroId).localeCompare(String(b.heroId), 'zh-CN', { numeric: true }),
    );
}
