/** @file 验证 @zaiji/game-assets 清单数据、7 品级色、六件套资格与 Vite 构建工具。 */
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  EIGHT_SYNC_SCOPES,
  FENGMO_CATALOG,
  GAME_NAV_ICON_NAMES,
  GAME_RARITY_STYLES,
  SHIKIGAMI_THEME_ENTRIES,
  SOUL_SUITS_CATALOG,
  getRarityStyle,
  getShikigamiThemeById,
  getSoulSuitMeta,
  isSixPieceEligibleSuit,
  resolveGameAssetUrl,
} from "../src/index.ts";
import {
  buildHeroSkillShardIndex,
  gameAssetsVitePlugin,
  resolveGameAssetsRoot,
  sha256Buffer,
} from "../src/vite/index.ts";

describe("@zaiji/game-assets 清单与构建期插件核验", () => {
  it("完整覆盖 7 品级配色、8 套式神 7 基因配方（6 人气 + 2 最新）、8 采集域与 23 页和风导航图标", () => {
    expect(Object.keys(GAME_RARITY_STYLES)).toEqual([
      "UR",
      "SP",
      "SSR",
      "SR",
      "R",
      "N",
      "素材",
    ]);
    expect(getRarityStyle("未知品级").rarity).toBe("N");
    expect(SHIKIGAMI_THEME_ENTRIES).toHaveLength(8);
    expect(
      SHIKIGAMI_THEME_ENTRIES.filter((x) => x.featuredTag === "popular"),
    ).toHaveLength(6);
    expect(
      SHIKIGAMI_THEME_ENTRIES.filter((x) => x.featuredTag === "latest"),
    ).toHaveLength(2);
    expect(getShikigamiThemeById("shiranui")?.heroName).toBe("不知火");
    expect(getShikigamiThemeById("dream")?.heroName).toBe("笼梦祸津神");
    expect(getShikigamiThemeById("keshiming")?.heroName).toBe("刻世命");
    expect(EIGHT_SYNC_SCOPES).toHaveLength(8);
    expect(FENGMO_CATALOG.extremeTraits).toHaveLength(7);
    expect(GAME_NAV_ICON_NAMES).toHaveLength(23);
    expect(resolveGameAssetUrl("souls", "300010.png")).toBe(
      "/assets/souls/300010.png",
    );
  });

  it("78 套御魂准确区分 57 普通 + 13 首领 + 8 助势六件套资格", () => {
    expect(SOUL_SUITS_CATALOG).toHaveLength(78);
    const sixList = SOUL_SUITS_CATALOG.filter((s) => s.sixPieceEligible);
    expect(sixList).toHaveLength(8);
    expect(isSixPieceEligibleSuit("村正")).toBe(true);
    expect(isSixPieceEligibleSuit("300105")).toBe(true);
    expect(isSixPieceEligibleSuit("招财猫")).toBe(false);
    expect(getSoulSuitMeta("荒骷髅")?.kind).toBe("boss");
  });

  it("Vite 工具链兼容解析资产根目录与真实式神技能分片索引", () => {
    const repoRoot = resolve(import.meta.dirname, "../../..");
    const resolved = resolveGameAssetsRoot(repoRoot);
    expect(resolved.families.length).toBeGreaterThan(0);

    const skillDir = resolve(
      repoRoot,
      "apps/desktop/src/shared/catalog/data/skill-details",
    );
    const shardIndex = buildHeroSkillShardIndex(skillDir);
    expect(Object.keys(shardIndex).length).toBeGreaterThan(200);
    expect(sha256Buffer(Buffer.from("zaiji"))).toHaveLength(64);
    expect(gameAssetsVitePlugin({ workspaceRoot: repoRoot }).name).toBe(
      "zaiji-game-assets",
    );
  });
});
