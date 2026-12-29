/** @file GLB v2 容器解析、封装及 Accessor 二进制编解码工具。 */
import {
  COMPONENT_BYTES,
  GLB_BIN_CHUNK,
  GLB_JSON_CHUNK,
  GLB_MAGIC,
  TYPE_COMPONENTS,
  type GltfAccessor,
  type GltfRoot,
} from './types.ts';

/**
 * 解析并校验标准 GLB v2 容器；拒绝魔数异常、非 4 字节对齐、截断或含外部二进制缓冲的输入。
 * @param bytes 原始 GLB 字节流。
 * @returns JSON 根节点与 BIN 字节缓冲。
 */
export function parseGlb(bytes: Buffer): { gltf: GltfRoot; bin: Buffer } {
  if (bytes.length < 20) throw new Error('GLB 文件头不完整');
  const magic = bytes.readUInt32LE(0);
  const version = bytes.readUInt32LE(4);
  const totalLength = bytes.readUInt32LE(8);
  if (magic !== GLB_MAGIC || version !== 2) throw new Error('不是有效的 GLB v2 文件');
  if (totalLength < 20 || totalLength !== bytes.length || totalLength % 4 !== 0) {
    throw new Error('GLB 声明总长度非法或未按 4 字节对齐');
  }
  const jsonLength = bytes.readUInt32LE(12);
  const jsonType = bytes.readUInt32LE(16);
  if (jsonType !== GLB_JSON_CHUNK || jsonLength % 4 !== 0 || 20 + jsonLength > totalLength) {
    throw new Error('GLB JSON 块头损坏或越界');
  }
  const gltf = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8')) as GltfRoot;
  if (!gltf || typeof gltf !== 'object' || Array.isArray(gltf)) {
    throw new Error('GLB JSON 根节点无效');
  }
  let bin: Buffer = Buffer.alloc(0);
  const binHeaderOffset = 20 + jsonLength;
  if (binHeaderOffset < totalLength) {
    if (binHeaderOffset + 8 > totalLength) throw new Error('GLB BIN 块头不完整');
    const binLength = bytes.readUInt32LE(binHeaderOffset);
    const binType = bytes.readUInt32LE(binHeaderOffset + 4);
    if (
      binType !== GLB_BIN_CHUNK ||
      binLength % 4 !== 0 ||
      binHeaderOffset + 8 + binLength !== totalLength
    ) {
      throw new Error('GLB BIN 块越界、未对齐或类型无效');
    }
    bin = bytes.subarray(binHeaderOffset + 8, binHeaderOffset + 8 + binLength);
  }
  const buffers = gltf.buffers ?? [];
  if (buffers.length > 1 || buffers.some((entry) => typeof entry.uri === 'string')) {
    throw new Error('不支持多缓冲或外部二进制 URI 的 GLB');
  }
  return { gltf, bin };
}

/**
 * 将 JSON 与 BIN 封装为按 4 字节对齐的合法 GLB v2 字节流。
 * @param gltf glTF 根对象。
 * @param bin 单一二进制缓冲。
 * @returns 完整 GLB 字节流。
 */
export function encodeGlb(gltf: GltfRoot, bin: Buffer): Buffer {
  const jsonRaw = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = (4 - (jsonRaw.length % 4)) % 4;
  const jsonChunk = jsonPad ? Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]) : jsonRaw;
  const binPad = (4 - (bin.length % 4)) % 4;
  const binChunk = binPad ? Buffer.concat([bin, Buffer.alloc(binPad, 0)]) : bin;
  const hasBin = binChunk.length > 0;
  const total = 12 + 8 + jsonChunk.length + (hasBin ? 8 + binChunk.length : 0);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(GLB_MAGIC, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(total, 8);
  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonChunk.length, 0);
  jsonHeader.writeUInt32LE(GLB_JSON_CHUNK, 4);
  if (!hasBin) return Buffer.concat([header, jsonHeader, jsonChunk]);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binChunk.length, 0);
  binHeader.writeUInt32LE(GLB_BIN_CHUNK, 4);
  return Buffer.concat([header, jsonHeader, jsonChunk, binHeader, binChunk]);
}

/**
 * 读取单个标量分量；normalized 为真时按 glTF 2.0 规范反归一化。
 * @param bin BIN 缓冲。
 * @param offset 字节偏移。
 * @param type 组件类型编码。
 * @param normalized 是否反归一化。
 * @returns 解码后的数值。
 */
function readScalar(bin: Buffer, offset: number, type: number, normalized: boolean): number {
  if (type === 5120) {
    const v = bin.readInt8(offset);
    return normalized ? Math.max(v / 127, -1) : v;
  }
  if (type === 5121) {
    const v = bin.readUInt8(offset);
    return normalized ? v / 255 : v;
  }
  if (type === 5122) {
    const v = bin.readInt16LE(offset);
    return normalized ? Math.max(v / 32767, -1) : v;
  }
  if (type === 5123) {
    const v = bin.readUInt16LE(offset);
    return normalized ? v / 65535 : v;
  }
  if (type === 5125) return bin.readUInt32LE(offset);
  if (type === 5126) return bin.readFloatLE(offset);
  throw new Error(`不支持的 Accessor 组件类型：${type}`);
}

/**
 * 读取指定 Accessor 的全部逻辑元组；遵循 glTF 2.0 3.6.2.2 支持无 bufferView 零初始化并严检缓冲边界。
 * @param gltf 解析后的 glTF JSON。
 * @param bin BIN 缓冲。
 * @param index Accessor 编号。
 * @param denormalize 为真时将 normalized 整数反归一化到浮点域，为假时保留原始编码值。
 * @returns 数值元组列表与原 Accessor 元数据。
 */
export function readAccessorTuples(
  gltf: GltfRoot,
  bin: Buffer,
  index: number,
  denormalize = true,
): { values: number[][]; acc: GltfAccessor } {
  const acc = gltf.accessors?.[index];
  if (!acc) throw new Error(`Accessor 越界：${index}`);
  if (acc.sparse) throw new Error(`不支持稀疏 Accessor：${index}`);
  const nc = TYPE_COMPONENTS[acc.type];
  const csz = COMPONENT_BYTES[acc.componentType];
  if (!nc || !csz) throw new Error(`Accessor 类型不受支持：${acc.type}/${acc.componentType}`);
  if ((acc.type === 'MAT2' || acc.type === 'MAT3') && csz < 4) {
    throw new Error(`不支持非 4 字节列对齐的矩阵 Accessor：${index}`);
  }
  if (!Number.isInteger(acc.count) || acc.count < 0) throw new Error(`Accessor 计数非法：${index}`);
  if (acc.bufferView === undefined) {
    return { values: Array.from({ length: acc.count }, () => new Array<number>(nc).fill(0)), acc };
  }
  const bv = gltf.bufferViews?.[acc.bufferView];
  if (!bv || bv.buffer !== 0) throw new Error(`BufferView 越界或非 0 号缓冲：${acc.bufferView}`);
  const bvOff = bv.byteOffset ?? 0;
  const accOff = acc.byteOffset ?? 0;
  const elemBytes = nc * csz;
  const stride = bv.byteStride ?? elemBytes;
  if (bvOff < 0 || accOff < 0 || bv.byteLength < 0 || bvOff + bv.byteLength > bin.length) {
    throw new Error(`BufferView 字节范围越界：${acc.bufferView}`);
  }
  if (stride < elemBytes) throw new Error(`BufferView byteStride 小于元素宽度：${acc.bufferView}`);
  if (acc.count > 0 && accOff + (acc.count - 1) * stride + elemBytes > bv.byteLength) {
    throw new Error(`Accessor 数据超出 BufferView 边界：${index}`);
  }
  const norm = denormalize && acc.normalized === true;
  const base = bvOff + accOff;
  const values: number[][] = new Array(acc.count);
  for (let i = 0; i < acc.count; i++) {
    const row = new Array<number>(nc);
    const rowBase = base + i * stride;
    for (let c = 0; c < nc; c++) {
      row[c] = readScalar(bin, rowBase + c * csz, acc.componentType, norm);
    }
    values[i] = row;
  }
  return { values, acc };
}

/**
 * 将扁平数值数组按指定组件类型打包为小端原始字节。
 * @param values 扁平数值列表。
 * @param componentType glTF 组件类型编码。
 * @returns 打包后的二进制缓冲。
 */
export function packTypedBuffer(values: readonly number[], componentType: number): Buffer {
  const csz = COMPONENT_BYTES[componentType];
  if (!csz) throw new Error(`不支持的写入组件类型：${componentType}`);
  const out = Buffer.alloc(values.length * csz);
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    const off = i * csz;
    if (componentType === 5120) out.writeInt8(v, off);
    else if (componentType === 5121) out.writeUInt8(v, off);
    else if (componentType === 5122) out.writeInt16LE(v, off);
    else if (componentType === 5123) out.writeUInt16LE(v, off);
    else if (componentType === 5125) out.writeUInt32LE(v, off);
    else out.writeFloatLE(v, off);
  }
  return out;
}
