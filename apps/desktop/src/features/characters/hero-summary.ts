/**
 * @file 将式神实例按类型汇总，选择一只真实实例作为列表展示代表。
 */
import type {
  CharacterCatalogEntry,
  CharacterRecord,
  HeroSummary,
} from '../../shared/types/character-types';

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
  /**
   * groups：按类型编号归集当前持有的式神实例。
   */
  const groups = new Map<string, CharacterRecord[]>();
  /**
   * hero 为单个实例，id 为对应类型编号。
   */
  for (const hero of heroes) {
    /** id 是实例对应的式神类型编号。 */
    const id = String(hero.heroId);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)?.push(hero);
  }
  /**
   * skillScore：计算实例的技能等级之和；缺失技能记录时返回 -1。
   * @param h 当前式神实例。
   * @returns 技能等级之和；缺失技能记录时返回 -1。
   */
  const skillScore = (h: CharacterRecord): number =>
    Array.isArray(h.skills)
      ? h.skills.reduce((sum, skill) => sum + (Number(skill.level) || 0), 0)
      : -1;
  /**
   * ids 为资料和实际持有类型的并集。
   */
  const ids = new Set([...Object.keys(catalog), ...groups.keys()]);
  /**
   * rarityOrder 规定游戏稀有度分组顺序，未识别稀有度排在末尾。
   */
  const rarityOrder = new Map(
    ['UR', 'SP', 'SSR', 'SR', 'R', 'N', '呱', '素材'].map((rarity, index) => [rarity, index]),
  );
  /**
   * id 是类型编号；同一种式神按技能、等级、星级选择代表。
   */
  return [...ids]
    .map((id) => {
      /**
       * copies 是持有实例；representative 是用于展示的真实实例；info 是资料库记录。
       */
      const copies = groups.get(id) || [];
      const representative = [...copies].sort(
        (a, b) =>
          skillScore(b) - skillScore(a) ||
          (Number(b.level) || 0) - (Number(a.level) || 0) ||
          (Number(b.star) || 0) - (Number(a.star) || 0),
      )[0];
      /** info 是当前类型的图鉴资料。 */
      const info = catalog[id];
      return {
        ...representative,
        heroId: representative?.heroId ?? id,
        isCatalogEntry: Boolean(info),
        canonicalName: info?.name ?? representative?.name ?? `未知式神（ID ${id}）`,
        avatar: info?.avatar ?? null,
        referenceSkills: info?.referenceSkills ?? [],
        collected: copies.length ? '已收集' : '未收集',
        rarity: info?.rarity ?? null,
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
