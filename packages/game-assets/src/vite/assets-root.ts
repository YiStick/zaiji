/** @file 构建期静态资产根目录解析与 SHA-256 摘要校验（兼容过渡期 public/assets）。 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

/** 资产根目录解析结果。 */
export interface ResolvedAssetsRoot {
  readonly assetsDir: string;
  readonly mode: "package-assets" | "legacy-public-bridge";
  readonly families: readonly string[];
}

/** 计算二进制缓冲区的标准小写 SHA-256 十六进制字符串。 */
export function sha256Buffer(buffer: Uint8Array): string {
  return createHash("sha256").update(buffer).digest("hex");
}

/** 列出指定资产根目录下的全部一级子目录类别（按字母稳定排序）。 */
export function listAssetFamilies(assetsDir: string): string[] {
  if (!existsSync(assetsDir)) return [];
  return readdirSync(assetsDir)
    .filter((entry) => {
      const full = join(assetsDir, entry);
      return statSync(full).isDirectory() && !entry.startsWith(".");
    })
    .sort();
}

/**
 * 解析当前工作区可用的静态原图根目录（Wave 0–1 兼容 apps/desktop/public/assets）。
 * @param workspaceRoot 单仓库根目录绝对路径。
 * @returns 解析出的资产目录、当前来源模式与一级分类列表。
 */
export function resolveGameAssetsRoot(
  workspaceRoot: string,
): ResolvedAssetsRoot {
  const pkgAssets = resolve(workspaceRoot, "packages/game-assets/assets");
  const legacyPublic = resolve(workspaceRoot, "apps/desktop/public/assets");

  const pkgFamilies = listAssetFamilies(pkgAssets);
  if (pkgFamilies.length >= 5) {
    return {
      assetsDir: pkgAssets,
      mode: "package-assets",
      families: pkgFamilies,
    };
  }
  const legacyFamilies = listAssetFamilies(legacyPublic);
  if (legacyFamilies.length > 0) {
    return {
      assetsDir: legacyPublic,
      mode: "legacy-public-bridge",
      families: legacyFamilies,
    };
  }
  return {
    assetsDir: pkgAssets,
    mode: "package-assets",
    families: pkgFamilies,
  };
}
