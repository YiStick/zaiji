/** @file 预览站 19 组全量 3,715 枚真实游戏原版素材组装器。 */
import { resolve } from "node:path";
import { loadCosmeticCollections } from "./catalog-plugin-cosmetics.ts";
import {
  listImageFiles,
  loadAwakeningItems,
  loadSoulItems,
  loadStaticAssetBuckets,
  readJsonDir,
} from "./catalog-plugin-names.ts";
import { loadHeroAndSkillCollections } from "./catalog-plugin-skills.ts";
import type { PlaygroundCatalogGroup } from "./catalog-plugin-static.ts";
import { CATALOG_GROUP_SUBFILTERS } from "./catalog-plugin-subfilters.ts";

/**
 * 组装全部 19 组全量真实游戏原版素材目录（3,715 枚，逐项核验磁盘文件存在）。
 * @param repoRoot 仓库根目录绝对路径。
 * @returns 分组数组与总计数。
 */
export function buildPlaygroundGameCatalog(repoRoot: string): {
  readonly groups: readonly PlaygroundCatalogGroup[];
  readonly total: number;
} {
  const publicAssets = resolve(repoRoot, "apps/desktop/public/assets");
  const catalogData = resolve(repoRoot, "apps/desktop/src/shared/catalog/data");
  const {
    resItems,
    realmItems,
    duelItems,
    hunlingItems,
    fengmoItems,
    roleItems,
    darumaItems,
    collectionItems,
  } = loadStaticAssetBuckets(publicAssets);
  const awakeningItems = loadAwakeningItems(repoRoot, publicAssets);
  const soulItems = loadSoulItems(repoRoot, publicAssets);
  const { shikiItems, shikiSkillItems, roleSkillItems } =
    loadHeroAndSkillCollections(publicAssets, catalogData, readJsonDir);
  const cosmeticFiles = new Set(listImageFiles(publicAssets, "cosmetics"));
  const cosmetics = loadCosmeticCollections(
    cosmeticFiles,
    catalogData,
    readJsonDir,
  );

  const groups: PlaygroundCatalogGroup[] = [
    {
      id: "resources",
      label: `资源与票券 (${resItems.length})`,
      items: resItems,
    },
    {
      id: "awakening",
      label: `觉醒材料 (${awakeningItems.length})`,
      subFilters: CATALOG_GROUP_SUBFILTERS.awakening,
      items: awakeningItems,
    },
    {
      id: "realm",
      label: `结界卡全星级 (${realmItems.length})`,
      subFilters: CATALOG_GROUP_SUBFILTERS.realm,
      items: realmItems,
    },
    { id: "duel", label: `斗技段位 (${duelItems.length})`, items: duelItems },
    {
      id: "hunlings",
      label: `契灵全集 (${hunlingItems.length})`,
      items: hunlingItems,
    },
    {
      id: "fengmo",
      label: `逢魔首领与极·词条 (${fengmoItems.length})`,
      subFilters: CATALOG_GROUP_SUBFILTERS.fengmo,
      items: fengmoItems,
    },
    {
      id: "souls",
      label: `御魂全量 (${soulItems.length})`,
      subFilters: CATALOG_GROUP_SUBFILTERS.souls,
      items: soulItems,
    },
    {
      id: "shikigami",
      label: `式神全量 (${shikiItems.length})`,
      subFilters: CATALOG_GROUP_SUBFILTERS.shikigami,
      items: shikiItems,
    },
    {
      id: "shikiSkills",
      label: `式神技能 (${shikiSkillItems.length})`,
      subFilters: CATALOG_GROUP_SUBFILTERS.shikiSkills,
      items: shikiSkillItems,
    },
    {
      id: "roles",
      label: `阴阳师与英杰 (${roleItems.length})`,
      items: roleItems,
    },
    {
      id: "roleSkills",
      label: `阴阳师与英杰技能 (${roleSkillItems.length})`,
      subFilters: CATALOG_GROUP_SUBFILTERS.roleSkills,
      items: roleSkillItems,
    },
    {
      id: "darumas",
      label: `四大达摩素材 (${darumaItems.length})`,
      items: darumaItems,
    },
    {
      id: "frames",
      label: `头像框全量 (${cosmetics.frameItems.length})`,
      subFilters: CATALOG_GROUP_SUBFILTERS.frames,
      items: cosmetics.frameItems,
    },
    {
      id: "shikiSkins",
      label: `式神皮肤 (${cosmetics.shikiSkinItems.length})`,
      subFilters: CATALOG_GROUP_SUBFILTERS.shikiSkins,
      items: cosmetics.shikiSkinItems,
    },
    {
      id: "onmyojiSkins",
      label: `阴阳师皮肤 (${cosmetics.onmyojiSkinItems.length})`,
      subFilters: CATALOG_GROUP_SUBFILTERS.onmyojiSkins,
      items: cosmetics.onmyojiSkinItems,
    },
    {
      id: "spSkins",
      label: `SP配色皮肤 (${cosmetics.spSkinItems.length})`,
      subFilters: CATALOG_GROUP_SUBFILTERS.spSkins,
      items: cosmetics.spSkinItems,
    },
    {
      id: "totemSkins",
      label: `御灵皮肤 (${cosmetics.totemSkinItems.length})`,
      subFilters: CATALOG_GROUP_SUBFILTERS.totemSkins,
      items: cosmetics.totemSkinItems,
    },
    {
      id: "scenes",
      label: `庭院与战斗主题 (${cosmetics.sceneItems.length})`,
      subFilters: CATALOG_GROUP_SUBFILTERS.scenes,
      items: cosmetics.sceneItems,
    },
    {
      id: "collection",
      label: `图鉴全收集原版标 (${collectionItems.length})`,
      items: collectionItems,
    },
  ];
  const total = groups.reduce((acc, g) => acc + g.items.length, 0);
  return { groups, total };
}
