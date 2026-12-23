/** @file 读取并校验前端构建清单，供离线资料和页面加载范围验证共用。 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** 构建检查需要的文件及依赖字段。 */
export interface ManifestEntry {
  /** 相对于构建目录的本地文件路径。 */
  file: string;
  /** 必须同时加载的静态模块编号。 */
  imports?: string[];
  /** 实际访问后才加载的动态模块编号。 */
  dynamicImports?: string[];
  /** 随该模块加载的样式产物路径。 */
  css?: string[];
}

/**
 * 校验清单的全部文件路径和依赖类型，不信任 JSON 的隐式类型。
 * @param directory 已完成构建的输出目录。
 * @returns 可供依赖图检查使用的模块清单。
 */
export function readBuildManifest(directory: string): Record<string, ManifestEntry> {
  /** value 是待校验 JSON；result 逐项保存已收窄的字段。 */
  const value: unknown = JSON.parse(readFileSync(join(directory, '.vite/manifest.json'), 'utf8'));
  const result: Record<string, ManifestEntry> = {};
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('构建清单格式异常');
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (!item || typeof item !== 'object' || !('file' in item) || typeof item.file !== 'string') {
      throw new Error(`构建清单缺少文件路径：${key}`);
    }
    /** entry 保留实际文件路径；field 为本次需要校验的依赖字段。 */
    const entry: ManifestEntry = { file: item.file };
    for (const field of ['imports', 'dynamicImports', 'css'] as const) {
      if (!(field in item)) continue;
      /** dependencies 是尚未收窄的依赖列表。 */
      const dependencies: unknown = (item as Record<string, unknown>)[field];
      if (
        !Array.isArray(dependencies) ||
        !(dependencies as unknown[]).every((id) => typeof id === 'string')
      ) {
        throw new Error(`构建依赖格式异常：${key}`);
      }
      entry[field] = dependencies as string[];
    }
    result[key] = entry;
  }
  return result;
}

/**
 * 遍历入口实际要求的静态模块，遇到遗漏依赖时明确失败。
 * @param key 入口模块编号。
 * @param manifest 已校验的清单。
 * @param seen 已访问编号，用于处理共享依赖和循环引用。
 * @returns 包含入口及其所有静态依赖的编号集合。
 */
export function staticImports(
  key: string,
  manifest: Record<string, ManifestEntry>,
  seen = new Set<string>(),
): Set<string> {
  if (seen.has(key)) return seen;
  if (!Object.hasOwn(manifest, key)) throw new Error(`构建清单缺少模块：${key}`);
  seen.add(key);
  for (const dependency of manifest[key].imports ?? []) staticImports(dependency, manifest, seen);
  return seen;
}
