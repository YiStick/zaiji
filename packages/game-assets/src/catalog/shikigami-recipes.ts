/** @file 式神 7 基因印象色配方清单加载与运行时 unknown 校验（6 人气 + 2 最新）。 */
import { parseAppearanceRecipe, type AppearanceRecipe } from "@zaiji/ui";
import rawThemes from "../../data/shikigami-themes.json" with { type: "json" };
import type { GameRarity } from "./rarity-styles.ts";

/** 式神印象色收录标签（高人气精选 / 最新实装）。 */
export type ShikigamiFeaturedTag = "popular" | "latest";

/** 绑定了式神元数据、品级与 7 色基因的领域配色配方。 */
export interface ShikigamiThemeEntry {
  readonly id: string;
  readonly heroId: string;
  readonly heroName: string;
  readonly skinTitle: string;
  readonly rarity: GameRarity;
  readonly featuredTag: ShikigamiFeaturedTag;
  readonly recipe: AppearanceRecipe;
}

/** 校验原始 JSON 为只读式神印象色条目数组。 */
export function validateShikigamiThemes(
  raw: unknown,
): readonly ShikigamiThemeEntry[] {
  if (!Array.isArray(raw)) {
    throw new Error("shikigami-themes.json 必须为数组");
  }
  return raw.map((item: unknown, idx) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new Error(`式神配方第 ${idx} 项不是对象`);
    }
    const rec = item as Record<string, unknown>;
    const parsed = parseAppearanceRecipe({ ...rec, kind: "preset" });
    if (
      !parsed ||
      typeof rec.heroId !== "string" ||
      typeof rec.heroName !== "string" ||
      typeof rec.skinTitle !== "string" ||
      typeof rec.rarity !== "string"
    ) {
      throw new Error(`式神配方第 ${idx} 项缺少必要字段`);
    }
    const featuredTag: ShikigamiFeaturedTag =
      rec.featuredTag === "latest" ? "latest" : "popular";
    return {
      id: parsed.id,
      heroId: rec.heroId,
      heroName: rec.heroName,
      skinTitle: rec.skinTitle,
      rarity: rec.rarity as GameRarity,
      featuredTag,
      recipe: parsed,
    };
  });
}

/** 已校验的 8 套内置式神印象色条目列表（6 人气 + 2 最新）。 */
export const SHIKIGAMI_THEME_ENTRIES: readonly ShikigamiThemeEntry[] =
  /*#__PURE__*/ validateShikigamiThemes(rawThemes);

/** 按配方 ID 查询式神印象色条目。 */
export function getShikigamiThemeById(
  id: string,
): ShikigamiThemeEntry | undefined {
  return SHIKIGAMI_THEME_ENTRIES.find((entry) => entry.id === id);
}
