/** @file 收集运行代码的静态资源引用及 GLB 外部依赖，生成必须保持原地址的发布清单。 */
import { closeSync, existsSync, fstatSync, openSync, readFileSync, readSync } from 'node:fs';
import { join, posix } from 'node:path';
import { listAssetFiles } from './asset-files.ts';

/** 收集实际存在的静态地址。@param root 工程目录。@param source public 根。@returns 相对路径集合。 */
export function runtimeAssetReferences(root: string, source: string): Set<string> {
  /** files 仅扫描运行源码和 HTML，测试及维护脚本不作为分发依据。 */
  const files = existsSync(join(root, 'src'))
    ? listAssetFiles(join(root, 'src'))
        .filter((file) => /\.(tsx?|css|json)$/.test(file))
        .map((file) => join(root, 'src', file))
    : [];
  files.push(...['index.html', 'pet.html'].map((file) => join(root, file)).filter(existsSync));
  /** references 去除查询参数；动态编号由完整图片家族保留。 */
  const references = new Set<string>();
  for (const file of files) {
    for (const match of readFileSync(file, 'utf8').matchAll(
      /\/(?:assets|third-party)\/[^\s"'`()<>{}]+/g,
    )) {
      /** reference 必须是普通 public 路径，不接受插值、转义或上级路径。 */
      const reference = match[0].slice(1).split(/[?#]/)[0];
      if (
        reference.includes('$') ||
        reference.includes('\\') ||
        reference.split('/').includes('..')
      )
        continue;
      if (existsSync(join(source, reference))) references.add(reference);
    }
  }
  return references;
}

/**
 * 读取模型的 JSON 首块，跳过占用大量空间的网格与动画字节。
 * @param source public 根。
 * @param model 需要发布的相对模型路径。
 * @returns 待核对依赖字段的模型配置。
 */
function readGlbJson(source: string, model: string): Record<string, unknown> {
  /** handle 由本次读取独占；校验和解析失败时也关闭。 */
  const handle = openSync(join(source, model), 'r');
  try {
    /** header 包含 GLB 文件头及首个 chunk 的长度和类型；size 为磁盘实际字节数。 */
    const header = Buffer.alloc(20);
    const size = fstatSync(handle).size;
    if (
      readSync(handle, header) !== header.length ||
      header.readUInt32LE(0) !== 0x46546c67 ||
      header.readUInt32LE(4) !== 2 ||
      header.readUInt32LE(8) !== size ||
      header.readUInt32LE(16) !== 0x4e4f534a
    )
      throw new Error(`GLB 结构无效：${model}`);
    /** length 是声明的 JSON 字节数；先核对上限，再分配实际需要的缓冲区。 */
    const length = header.readUInt32LE(12);
    if (length > size - header.length) throw new Error(`GLB JSON 首块截断：${model}`);
    const json = Buffer.alloc(length);
    if (readSync(handle, json) !== length) throw new Error(`GLB JSON 首块截断：${model}`);
    /** value 从外部模型读入，数组和空值无法提供依赖字段。 */
    const value: unknown = JSON.parse(json.toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new Error(`GLB JSON 无效：${model}`);
    return value as Record<string, unknown>;
  } finally {
    closeSync(handle);
  }
}

/** 解析模型外部依赖。@param source public 根。@param models 需要发布的 GLB。@returns 保持原地址的文件。 */
export function glbAssetDependencies(source: string, models: string[]): Set<string> {
  /** dependencies 不包含 bufferView 或内嵌 data URI。 */
  const dependencies = new Set<string>();
  for (const model of models) {
    /** value 是模型声明的首块配置，后续只读取资源 URI 字段。 */
    const value = readGlbJson(source, model);
    for (const field of ['buffers', 'images']) {
      /** entries、entry 为外部 URI 所在数组及其待核实条目。 */
      const entries = value[field];
      if (entries === undefined) continue;
      if (!Array.isArray(entries)) throw new Error(`GLB ${field} 不是数组：${model}`);
      for (const entry of entries as unknown[]) {
        if (!entry || typeof entry !== 'object') throw new Error(`GLB 依赖项无效：${model}`);
        /** uri 来自模型实际配置，不依据旁边同名导出文件猜测。 */
        const uri: unknown = (entry as Record<string, unknown>).uri;
        if (uri === undefined || (typeof uri === 'string' && uri.startsWith('data:'))) continue;
        if (typeof uri !== 'string' || /^(?:[a-z]+:|\/)/i.test(uri) || uri.includes('\\'))
          throw new Error(`GLB 外部 URI 不支持：${model}`);
        /** dependency 允许规范相对地址，越出 public 或缺失的依赖会中止构建。 */
        const dependency = posix.normalize(
          posix.join(posix.dirname(model), decodeURIComponent(uri)),
        );
        if (dependency.startsWith('../') || !existsSync(join(source, dependency)))
          throw new Error(`GLB 依赖缺失：${dependency}`);
        dependencies.add(dependency);
      }
    }
  }
  return dependencies;
}

/** 判断必要原地址文件。@param file public 路径。@param references 实际引用。@returns 是否随包保留。 */
export function keepPublishedFile(file: string, references: Set<string>): boolean {
  // 动画经动态地址选择；来源和许可文本保留用于追溯。
  return (
    references.has(file) ||
    /^assets\/hunlings\/[^/]+\.webp$/.test(file) ||
    file.endsWith('.md') ||
    /^third-party\/.+\/(?:LICENSE|NOTICE)(?:\.[^/]*)?$/i.test(file)
  );
}
