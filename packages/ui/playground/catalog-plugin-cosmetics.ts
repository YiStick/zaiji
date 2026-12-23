/** @file 预览站外观藏品（头像框、四类皮肤、庭院与战斗主题）分类加载辅助。 */
import { resolve } from "node:path";
import type { PlaygroundCatalogItem } from "./catalog-plugin-static.ts";

/** 单条外观目录 JSON 记录结构。 */
interface CosmeticRow {
  readonly id: string;
  readonly kind: string;
  readonly name: string;
  readonly ownerName: string | null;
  readonly category: string;
  readonly tags?: readonly string[];
}

/** 外观目录汇总集合。 */
export interface CosmeticCollections {
  readonly frameItems: readonly PlaygroundCatalogItem[];
  readonly shikiSkinItems: readonly PlaygroundCatalogItem[];
  readonly onmyojiSkinItems: readonly PlaygroundCatalogItem[];
  readonly spSkinItems: readonly PlaygroundCatalogItem[];
  readonly totemSkinItems: readonly PlaygroundCatalogItem[];
  readonly sceneItems: readonly PlaygroundCatalogItem[];
}

const SP_PALETTE = new Set([
  "绀色",
  "京紫",
  "真红",
  "青竹",
  "薄香",
  "白堇",
  "浅葱",
  "山吹",
]);
const ONMYOJI_OWNERS = new Set([
  "晴明",
  "神乐",
  "源博雅",
  "八百比丘尼",
  "源赖光",
]);
const TOTEM_OWNERS = new Set(["苍龙", "白藏主", "朱雀", "白虎", "苍玉之使"]);

/** 归一化头像框主子分类。 */
function classifyFrame(category: string): string {
  if (category.includes("头像套装")) return "头像套装";
  return category.split(" / ")[0] || "专属活动";
}

/** 按标签识别式神皮肤稀有层级。 */
function classifyShikiSkin(tags?: readonly string[]): string {
  const list = tags ?? [];
  const hasDiancang = list.includes("典藏收集");
  const hasLimited = list.includes("限定");
  if (hasDiancang && hasLimited) return "臻藏皮肤";
  if (hasDiancang) return "典藏皮肤";
  if (hasLimited) return "限定皮肤";
  return "常规皮肤";
}

/**
 * 扫描并分类全部外观藏品原图（1359 头像框 + 966 皮肤 + 41 庭院/战斗主题）。
 * @param cosmeticFiles 已核实存在的 cosmetics 图片文件名集合。
 * @param catalogData 离线目录数据根路径。
 * @param readJsonDir 目录 JSON 分片读取器。
 * @returns 拆分为 6 组的外观资产列表。
 */
export function loadCosmeticCollections(
  cosmeticFiles: ReadonlySet<string>,
  catalogData: string,
  readJsonDir: <T>(dir: string) => T[],
): CosmeticCollections {
  const rows = readJsonDir<CosmeticRow[]>(
    resolve(catalogData, "cosmetics"),
  ).flat();
  const has = (file: string) => cosmeticFiles.has(file);

  const frameItems = rows
    .filter((c) => c.kind === "frame" && has(`frame-${c.id}.png`))
    .map((c) => {
      const sub = classifyFrame(c.category);
      return {
        id: c.id,
        name: c.name,
        meta: `${sub} · ${c.id}`,
        src: `/assets/cosmetics/frame-${c.id}.png`,
        sub,
      };
    });

  const skins = rows.filter(
    (c) => c.kind === "skin" && has(`skin-${c.id}.png`),
  );
  const shikiSkinItems = skins
    .filter((c) => c.category === "式神皮肤")
    .map((c) => {
      const sub = classifyShikiSkin(c.tags);
      return {
        id: c.id,
        name: c.name,
        meta: `${c.ownerName ?? "式神"} · ${sub}`,
        src: `/assets/cosmetics/skin-${c.id}.png`,
        sub,
      };
    });

  const onmyojiSkinItems = skins
    .filter((c) => c.category === "阴阳师皮肤")
    .map((c) => {
      const owner =
        c.ownerName && ONMYOJI_OWNERS.has(c.ownerName) ? c.ownerName : "其他";
      return {
        id: c.id,
        name: c.name,
        meta: `${owner} · ${c.id}`,
        src: `/assets/cosmetics/skin-${c.id}.png`,
        sub: owner,
      };
    });

  const spSkinItems = skins
    .filter((c) => c.category === "SP配色")
    .map((c) => {
      const color = SP_PALETTE.has(c.name) ? c.name : "其他配色";
      return {
        id: c.id,
        name: `${c.ownerName ?? "式神"}·${c.name}`,
        meta: `SP配色 · ${c.id}`,
        src: `/assets/cosmetics/skin-${c.id}.png`,
        sub: color,
      };
    });

  const totemSkinItems = skins
    .filter((c) => c.category === "御灵皮肤")
    .map((c) => {
      const owner =
        c.ownerName && TOTEM_OWNERS.has(c.ownerName) ? c.ownerName : "其他御灵";
      return {
        id: c.id,
        name: c.name,
        meta: `${owner} · ${c.id}`,
        src: `/assets/cosmetics/skin-${c.id}.png`,
        sub: owner,
      };
    });

  const sceneItems: PlaygroundCatalogItem[] = [
    ...rows
      .filter((c) => c.kind === "yard" && has(`yard-${c.id}.png`))
      .map((c) => ({
        id: `yard-${c.id}`,
        name: c.name,
        meta: `庭院皮肤 · ${c.id}`,
        src: `/assets/cosmetics/yard-${c.id}.png`,
        sub: "庭院皮肤",
      })),
    ...rows
      .filter((c) => c.kind === "battle" && has(`battle-${c.id}.png`))
      .map((c) => ({
        id: `battle-${c.id}`,
        name: c.name,
        meta: `战斗主题 · ${c.id}`,
        src: `/assets/cosmetics/battle-${c.id}.png`,
        sub: "战斗主题",
      })),
  ];

  return {
    frameItems,
    shikiSkinItems,
    onmyojiSkinItems,
    spSkinItems,
    totemSkinItems,
    sceneItems,
  };
}
