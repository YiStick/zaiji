/** @file 8 域采集范围、结界卡、逢魔词条、觉醒材料与静态原图逻辑路径解析。 */
import rawAwakening from "../../data/awakening-materials.json" with { type: "json" };
import rawFengmo from "../../data/fengmo-bosses.json" with { type: "json" };
import rawRealmCards from "../../data/realm-cards.json" with { type: "json" };

/** 读取器与局部刷新共用的 8 大数据域标识。 */
export type SyncScopeId =
  | "profile"
  | "resources"
  | "shikigami"
  | "souls"
  | "presets"
  | "realm"
  | "cosmetics"
  | "activity";

/** 8 大只读采集域标准中文定义列表。 */
export const EIGHT_SYNC_SCOPES: readonly {
  readonly id: SyncScopeId;
  readonly label: string;
}[] = [
  { id: "profile", label: "角色概况" },
  { id: "resources", label: "货币票券" },
  { id: "shikigami", label: "式神录" },
  { id: "souls", label: "御魂库" },
  { id: "presets", label: "预设阵容" },
  { id: "realm", label: "结界卡" },
  { id: "cosmetics", label: "外观藏品" },
  { id: "activity", label: "日常周常" },
] as const;

/** 结界卡种类元数据。 */
export interface RealmCardCatalogItem {
  readonly id: string;
  readonly name: string;
  readonly category: "base" | "variant" | "special";
  readonly minStar: number;
  readonly maxStar: number;
  readonly primaryReward: string;
}

/** 逢魔首领与极·逢魔词条元数据。 */
export interface FengmoCatalogData {
  readonly bosses: readonly {
    readonly id: string;
    readonly name: string;
    readonly weekday: number;
    readonly extremeSupported: boolean;
  }[];
  readonly extremeTraits: readonly {
    readonly id: string;
    readonly name: string;
    readonly summary: string;
  }[];
}

/** 觉醒材料元数据（业火轮/风转符/水灵鲤/天雷鼓 · 低/中/高级）。 */
export interface AwakeningMaterialItem {
  readonly id: string;
  readonly name: string;
  readonly element: "业火轮" | "风转符" | "水灵鲤" | "天雷鼓";
  readonly tier: "低级" | "中级" | "高级";
  readonly file: string;
  readonly source: string;
  readonly sha256: string;
}

/** 已收录的结界卡目录清单。 */
export const REALM_CARD_ITEMS =
  rawRealmCards as readonly RealmCardCatalogItem[];

/** 已收录的逢魔首领与极·逢魔 7 词条数据。 */
export const FENGMO_CATALOG = rawFengmo as FengmoCatalogData;

/** 已收录的 12 枚觉醒材料原版图标清单。 */
export const AWAKENING_MATERIALS =
  rawAwakening as readonly AwakeningMaterialItem[];

/**
 * 拼装逻辑资产访问 URL（不猜测文件名，调用方传入已核实类别与文件名）。
 * @param family 资产类别目录名（如 shikigami / souls / realm-cards）。
 * @param fileName 已核实文件名（含扩展名）。
 * @param baseUrl 基础路径前缀，默认 '/assets'。
 * @returns 规范化 URL。
 */
export function resolveGameAssetUrl(
  family: string,
  fileName: string,
  baseUrl = "/assets",
): string {
  const cleanBase = baseUrl.endsWith("/") ? baseUrl.slice(0, -1) : baseUrl;
  return `${cleanBase}/${family}/${fileName}`;
}
