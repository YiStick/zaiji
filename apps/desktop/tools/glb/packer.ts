/** @file GLB 紧凑 BufferView 与 Accessor 打包器，按类别与步长聚合、4 字节对齐并按内容哈希去重。 */
import { assetHash } from '../asset-files.ts';
import {
  COMPONENT_BYTES,
  TYPE_COMPONENTS,
  type GltfAccessor,
  type GltfBufferView,
} from './types.ts';

/** 内部打包桶：按类别聚合 Accessor 减少 BufferView 数量。 */
interface PackBucket {
  target?: number;
  chunks: Buffer[];
  length: number;
  byteStride?: number;
  accessorCount: number;
}

/** 待定 Accessor 项，在 finish 时解析为最终 BufferView 编号。 */
interface PendingAccessor {
  bucket: string;
  byteOffset: number;
  meta: Omit<GltfAccessor, 'bufferView' | 'byteOffset'>;
}

/** 紧凑 BufferView 与 Accessor 打包器（默认 4 字节对齐，严格满足 glTF 2.0 5.11.4 byteStride 规范）。 */
export class GlbPacker {
  private readonly buckets = new Map<string, PackBucket>();
  private readonly pending: PendingAccessor[] = [];
  private readonly dedup = new Map<string, number>();

  /**
   * 写入原始字节块到独立命名桶（供内嵌图片复用）。
   * @param bucketKey 唯一桶键。
   * @param data 原始字节块。
   * @returns 桶键。
   */
  addRawBucket(bucketKey: string, data: Buffer): string {
    this.buckets.set(bucketKey, { chunks: [data], length: data.length, accessorCount: 0 });
    return bucketKey;
  }

  /**
   * 添加一个 Accessor 到指定桶；若 dedupTag 与内容一致则复用已有 Accessor 编号。
   * 对 ARRAY_BUFFER（34962）按元素宽度与 4 字节对齐规则隔离桶，保证多 Accessor 共享时 byteStride 恒合法。
   * @param bucketKey 逻辑桶键。
   * @param target GPU 缓冲目标（34962 / 34963 / undefined）。
   * @param data 编码后的 Accessor 字节。
   * @param meta Accessor 元数据。
   * @param dedupTag 可选去重前缀。
   * @returns 新或复用的 Accessor 编号。
   */
  addAccessor(
    bucketKey: string,
    target: number | undefined,
    data: Buffer,
    meta: Omit<GltfAccessor, 'bufferView' | 'byteOffset'>,
    dedupTag?: string,
  ): number {
    const dedupKey = dedupTag
      ? `${dedupTag}:${meta.componentType}:${meta.type}:${meta.normalized === true}:${assetHash(data)}`
      : undefined;
    if (dedupKey !== undefined) {
      const existing = this.dedup.get(dedupKey);
      if (existing !== undefined) return existing;
    }
    const elemBytes = TYPE_COMPONENTS[meta.type] * COMPONENT_BYTES[meta.componentType];
    const resolvedKey =
      target === 34962
        ? elemBytes % 4 === 0 && elemBytes >= 4 && elemBytes <= 252
          ? `${bucketKey}_${meta.type}_${meta.componentType}`
          : `${bucketKey}_iso_${this.pending.length}`
        : bucketKey;

    let bucket = this.buckets.get(resolvedKey);
    if (!bucket) {
      bucket = {
        target,
        chunks: [],
        length: 0,
        byteStride: target === 34962 && elemBytes % 4 === 0 ? elemBytes : undefined,
        accessorCount: 0,
      };
      this.buckets.set(resolvedKey, bucket);
    }
    const pad = (4 - (bucket.length % 4)) % 4;
    if (pad) {
      bucket.chunks.push(Buffer.alloc(pad));
      bucket.length += pad;
    }
    const byteOffset = bucket.length;
    bucket.chunks.push(data);
    bucket.length += data.length;
    bucket.accessorCount += 1;
    const idx = this.pending.length;
    this.pending.push({ bucket: resolvedKey, byteOffset, meta });
    if (dedupKey !== undefined) this.dedup.set(dedupKey, idx);
    return idx;
  }

  /**
   * 汇总所有桶生成紧凑单一 BIN 缓冲、BufferView 列表及 Accessor 列表。
   * @returns 最终 BIN、BufferView、Accessor 及桶名到视图编号映射。
   */
  finish(): {
    bin: Buffer;
    bufferViews: GltfBufferView[];
    accessors: GltfAccessor[];
    bucketToView: Map<string, number>;
  } {
    const binParts: Buffer[] = [];
    let offset = 0;
    const bufferViews: GltfBufferView[] = [];
    const bucketToView = new Map<string, number>();
    for (const [key, bucket] of this.buckets) {
      const pad = (4 - (offset % 4)) % 4;
      if (pad) {
        binParts.push(Buffer.alloc(pad));
        offset += pad;
      }
      const view: GltfBufferView = { buffer: 0, byteOffset: offset, byteLength: bucket.length };
      if (bucket.target !== undefined) view.target = bucket.target;
      // 遵循 glTF 2.0 5.11.4：多顶点属性共享 ARRAY_BUFFER 时显式声明 4 字节对齐的 byteStride。
      if (bucket.target === 34962 && bucket.accessorCount > 1 && bucket.byteStride) {
        view.byteStride = bucket.byteStride;
      }
      bucketToView.set(key, bufferViews.length);
      bufferViews.push(view);
      binParts.push(...bucket.chunks);
      offset += bucket.length;
    }
    const accessors: GltfAccessor[] = this.pending.map((item) => ({
      bufferView: bucketToView.get(item.bucket)!,
      byteOffset: item.byteOffset,
      ...item.meta,
    }));
    return { bin: Buffer.concat(binParts), bufferViews, accessors, bucketToView };
  }
}
