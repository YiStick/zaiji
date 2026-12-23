/** @file 全仓离线资源转换管线登记总表与资产目录完整性审计子命令。 */
import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

/** 单条收口登记的离线资产转换管线元数据。 */
export interface RegisteredAssetPipeline {
  readonly id: string;
  readonly targetFamily: string;
  readonly kind: "2d-atlas" | "3d-glb" | "json-shard";
  readonly description: string;
}

/** 统一收口的历史与 2.0 离线资源提取转换管线注册表（禁止业务仓再散落裸脚本）。 */
export const CONSOLIDATED_EXTRACTOR_PIPELINES: readonly RegisteredAssetPipeline[] =
  [
    {
      id: "shikigami-avatars",
      targetFamily: "shikigami",
      kind: "2d-atlas",
      description: "式神与阴阳师原版圆形/方框头像拆帧与 RGBA 哈希去重",
    },
    {
      id: "soul-suit-icons",
      targetFamily: "souls",
      kind: "2d-atlas",
      description: "78 套御魂原版套装图标提取与透明边缘校验",
    },
    {
      id: "realm-and-cosmetics",
      targetFamily: "realm-cards",
      kind: "2d-atlas",
      description: "17 类结界卡、8 类契灵与头像框/徽章原图提取",
    },
    {
      id: "stage3d-shikigami-onmyoji",
      targetFamily: "pet-models",
      kind: "3d-glb",
      description: "式神与阴阳师骨骼网格动作解包（自动剔除 2 帧口型静态帧）",
    },
    {
      id: "hero-skill-and-panel-shards",
      targetFamily: "catalog-shards",
      kind: "json-shard",
      description: "式神技能描述分片与逐级基础面板离线索引校验",
    },
  ];

/** 资产目录审计结果摘要。 */
export interface AssetCatalogAuditReport {
  readonly registeredPipelineCount: number;
  readonly verifiedFamilies: readonly string[];
  readonly totalAssetFiles: number;
}

function countFilesRecursive(dir: string): number {
  if (!existsSync(dir)) return 0;
  let count = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) count += countFilesRecursive(full);
    else count += 1;
  }
  return count;
}

/** 审计指定静态资产根目录已落盘的资源族与总文件数。 */
export function auditConsolidatedAssets(
  assetsRoot: string,
): AssetCatalogAuditReport {
  const absRoot = resolve(assetsRoot);
  const families = existsSync(absRoot)
    ? readdirSync(absRoot, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort()
    : [];
  return {
    registeredPipelineCount: CONSOLIDATED_EXTRACTOR_PIPELINES.length,
    verifiedFamilies: families,
    totalAssetFiles: countFilesRecursive(absRoot),
  };
}
