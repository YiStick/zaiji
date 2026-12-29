/** @file 纯核心 glTF 2.0 零扩展 GLB 体积优化器（网格权重/UV 归一化 + 动画瘦身 + BufferView 合并）。 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeAssetFile } from './asset-files.ts';
import { encodeGlb, packTypedBuffer, parseGlb, readAccessorTuples } from './glb/binary.ts';
import { optimizeAnimations } from './glb/optimize-anim.ts';
import { GlbPacker } from './glb/packer.ts';
import type { GlbOptimizeStats, GltfAccessor, GltfRoot } from './glb/types.ts';

/** 直接引用 BufferView/Accessor 索引的压缩或实例化扩展，重建索引前必须显式阻断以防破坏。 */
const UNSUPPORTED_INDEX_EXTENSIONS = new Set([
  'KHR_draco_mesh_compression',
  'EXT_meshopt_compression',
  'EXT_mesh_gpu_instancing',
]);

/**
 * 将 4 分量蒙皮权重精确量化为 glTF 2.0 UNSIGNED_SHORT 归一化整数，并守恒和为 65535（1.0）。
 * @param values 原始权重元组。
 * @returns 量化缓冲；若存在越界负值或大于 1 的权重则返回空值以回退原编码。
 */
export function quantizeSkinWeightsU16(values: readonly number[][]): Buffer | null {
  const flat: number[] = new Array(values.length * 4);
  for (let i = 0; i < values.length; i++) {
    const row = values[i];
    if (row.length !== 4) return null;
    let rawSum = 0;
    const q = [0, 0, 0, 0];
    let qSum = 0;
    let maxIdx = 0;
    for (let c = 0; c < 4; c++) {
      if (!Number.isFinite(row[c]) || row[c] < -1e-6 || row[c] > 1 + 1e-6) return null;
      rawSum += row[c];
      q[c] = Math.round(Math.max(0, Math.min(1, row[c])) * 65535);
      qSum += q[c];
      if (q[c] > q[maxIdx]) maxIdx = c;
    }
    if (Math.abs(rawSum - 1) < 1e-4 && qSum !== 65535) {
      q[maxIdx] = Math.max(0, Math.min(65535, q[maxIdx] + (65535 - qSum)));
    }
    for (let c = 0; c < 4; c++) flat[i * 4 + c] = q[c];
  }
  return packTypedBuffer(flat, 5123);
}

/**
 * 将位于 [0, 1] 闭区间内的 UV 坐标量化为 UNSIGNED_SHORT 归一化整数；越界时返回空值回退原编码。
 * @param values 原始 UV 元组。
 * @returns 量化缓冲或空值。
 */
export function quantizeUnitUvU16(values: readonly number[][]): Buffer | null {
  const flat: number[] = new Array(values.length * 2);
  for (let i = 0; i < values.length; i++) {
    const row = values[i];
    if (row.length !== 2) return null;
    const [u, v] = row;
    if (!Number.isFinite(u) || !Number.isFinite(v) || u < 0 || u > 1 || v < 0 || v > 1) return null;
    flat[i * 2] = Math.round(u * 65535);
    flat[i * 2 + 1] = Math.round(v * 65535);
  }
  return packTypedBuffer(flat, 5123);
}

/** 将二维数值元组展平为一维数组。 */
function flattenTuples(values: readonly number[][]): number[] {
  const flat: number[] = [];
  for (const row of values) for (const x of row) flat.push(x);
  return flat;
}

/** 复制单个顶点属性或索引 Accessor 到紧凑打包器；非目标 normalized 属性原样透传保留原始编码与 min/max。 */
function packMeshAttribute(
  gltf: GltfRoot,
  bin: Buffer,
  packer: GlbPacker,
  cache: Map<number, number>,
  attr: string,
  oldIndex: number,
  target: number,
): number {
  const cached = cache.get(oldIndex);
  if (cached !== undefined) return cached;
  const origAcc = gltf.accessors?.[oldIndex];
  if (
    origAcc &&
    (attr === 'WEIGHTS_0' || attr === 'TEXCOORD_0') &&
    origAcc.componentType === 5126
  ) {
    const { values } = readAccessorTuples(gltf, bin, oldIndex, true);
    const quantized =
      attr === 'WEIGHTS_0'
        ? { buf: quantizeSkinWeightsU16(values), type: 'VEC4' }
        : { buf: quantizeUnitUvU16(values), type: 'VEC2' };
    if (quantized.buf) {
      const idx = packer.addAccessor(`mesh_${attr}`, target, quantized.buf, {
        componentType: 5123,
        normalized: true,
        count: values.length,
        type: quantized.type,
      });
      cache.set(oldIndex, idx);
      return idx;
    }
  }
  // 透传路径按原始编码值读取（不反归一化），完整保留原 componentType / normalized / min / max。
  const { values, acc } = readAccessorTuples(gltf, bin, oldIndex, false);
  const meta: Omit<GltfAccessor, 'bufferView' | 'byteOffset'> = {
    componentType: acc.componentType,
    ...(acc.normalized ? { normalized: true } : {}),
    count: values.length,
    type: acc.type,
    ...(acc.min ? { min: acc.min } : {}),
    ...(acc.max ? { max: acc.max } : {}),
  };
  const data = packTypedBuffer(flattenTuples(values), acc.componentType);
  const idx = packer.addAccessor(`mesh_${attr}`, target, data, meta);
  cache.set(oldIndex, idx);
  return idx;
}

/**
 * 对单个 GLB v2 字节流执行纯原生 glTF 2.0 体积优化，零扩展、零顶点重排、零外置贴图变更。
 * @param source 原始 GLB 字节流。
 * @returns 优化后的 GLB 字节流与详细统计。
 */
export function optimizeGlbBuffer(source: Buffer): { output: Buffer; stats: GlbOptimizeStats } {
  const { gltf, bin } = parseGlb(source);
  for (const ext of [...(gltf.extensionsUsed ?? []), ...(gltf.extensionsRequired ?? [])]) {
    if (UNSUPPORTED_INDEX_EXTENSIONS.has(ext)) {
      throw new Error(`不支持含索引依赖扩展的 GLB 优化：${ext}`);
    }
  }
  const beforeBufferViews = gltf.bufferViews?.length ?? 0;
  const beforeAccessors = gltf.accessors?.length ?? 0;
  const packer = new GlbPacker();
  const attrCache = new Map<number, number>();
  const indexCache = new Map<number, number>();

  for (const mesh of gltf.meshes ?? []) {
    for (const prim of mesh.primitives) {
      if (prim.indices !== undefined) {
        prim.indices = packMeshAttribute(
          gltf,
          bin,
          packer,
          indexCache,
          'INDICES',
          prim.indices,
          34963,
        );
      }
      for (const [attr, i] of Object.entries(prim.attributes)) {
        prim.attributes[attr] = packMeshAttribute(gltf, bin, packer, attrCache, attr, i, 34962);
      }
      for (const morph of prim.targets ?? []) {
        for (const [attr, i] of Object.entries(morph)) {
          morph[attr] = packMeshAttribute(gltf, bin, packer, attrCache, `MORPH_${attr}`, i, 34962);
        }
      }
    }
  }
  for (const skin of gltf.skins ?? []) {
    if (skin.inverseBindMatrices === undefined) continue;
    const { values } = readAccessorTuples(gltf, bin, skin.inverseBindMatrices);
    const data = packTypedBuffer(flattenTuples(values), 5126);
    skin.inverseBindMatrices = packer.addAccessor('skin_ibm', undefined, data, {
      componentType: 5126,
      count: values.length,
      type: 'MAT4',
    });
  }
  const imageBuckets = new Map<number, string>();
  for (const [idx, image] of (gltf.images ?? []).entries()) {
    if (image.bufferView === undefined) continue;
    const oldBv = gltf.bufferViews?.[image.bufferView];
    if (!oldBv || oldBv.buffer !== 0)
      throw new Error(`内嵌图片 BufferView 无效：${image.bufferView}`);
    const start = oldBv.byteOffset ?? 0;
    if (start < 0 || oldBv.byteLength < 0 || start + oldBv.byteLength > bin.length) {
      throw new Error(`内嵌图片 BufferView 字节越界：${image.bufferView}`);
    }
    const slice = Buffer.from(bin.subarray(start, start + oldBv.byteLength));
    imageBuckets.set(idx, packer.addRawBucket(`image_${idx}`, slice));
  }

  const { animations, stats: animation } = optimizeAnimations(gltf, bin, packer);
  const packed = packer.finish();
  for (const [idx, bucketKey] of imageBuckets) {
    gltf.images![idx].bufferView = packed.bucketToView.get(bucketKey)!;
  }
  gltf.animations = animations;
  gltf.bufferViews = packed.bufferViews;
  gltf.accessors = packed.accessors;
  gltf.buffers = packed.bin.length > 0 ? [{ byteLength: packed.bin.length }] : [];

  const output = encodeGlb(gltf, packed.bin);
  return {
    output,
    stats: {
      beforeBytes: source.length,
      afterBytes: output.length,
      beforeBufferViews,
      afterBufferViews: packed.bufferViews.length,
      beforeAccessors,
      afterAccessors: packed.accessors.length,
      animation,
    },
  };
}

const isCli = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  const [inputArg, outputArg] = process.argv.slice(2);
  if (!inputArg) throw new Error('用法：node tools/optimize-glb.ts <input.glb> [output.glb]');
  const { output, stats } = optimizeGlbBuffer(readFileSync(resolve(inputArg)));
  writeAssetFile(resolve(outputArg ?? inputArg), output);
  console.info(JSON.stringify(stats));
}
