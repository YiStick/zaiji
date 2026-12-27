/** @file 3D 网格动作转换管线：跳过 2 帧静态口型位姿并封装标准二进制 glTF 2.0 (.glb)。 */

const GLB_MAGIC = 0x46546c67; // "glTF"
const GLB_VERSION = 2;
const CHUNK_JSON = 0x4e4f534a; // "JSON"
const CHUNK_BIN = 0x004e4942; // "BIN\0"
const MAX_GLB_UINT32_BYTES = 0xffff_ffff;

/** 原始骨骼动作片段元数据。 */
export interface RawAnimationSequence {
  readonly name: string;
  readonly frameCount: number;
  readonly durationSec: number;
}

/** 导出的标准 animations.json 清单格式（对齐 @zaiji/stage3d）。 */
export interface ExportedAnimationsManifest {
  readonly modelId: string;
  readonly branch: "shikigami" | "onmyoji";
  readonly clips: readonly {
    readonly name: string;
    readonly durationSec: number;
    readonly frameCount: number;
  }[];
}

/**
 * 过滤掉小于等于 2 帧的静态口型或占位缓存姿势，仅保留真实骨骼动画。
 * @param clips 原始动作列表。
 * @returns 有效动作列表。
 */
export function filterValidAnimationClips(
  clips: readonly RawAnimationSequence[],
): RawAnimationSequence[] {
  return clips.filter(
    (clip) =>
      Number.isInteger(clip.frameCount) &&
      clip.frameCount > 2 &&
      Number.isFinite(clip.durationSec) &&
      clip.durationSec > 0,
  );
}

/** 生成与 @zaiji/stage3d 双分支契约一致的 animations.json 结构。 */
export function buildAnimationsManifest(
  modelId: string,
  branch: "shikigami" | "onmyoji",
  rawClips: readonly RawAnimationSequence[],
): ExportedAnimationsManifest {
  const valid = filterValidAnimationClips(rawClips);
  return {
    modelId,
    branch,
    clips: valid.map((c) => ({
      name: c.name,
      durationSec: Number(c.durationSec.toFixed(4)),
      frameCount: c.frameCount,
    })),
  };
}

function padBuffer4(buf: Buffer, padByte: number): Buffer {
  const rem = buf.length % 4;
  if (rem === 0) return buf;
  return Buffer.concat([buf, Buffer.alloc(4 - rem, padByte)]);
}

/** 计算并校验 GLB 容器总字节数未超出 uint32 (4 GiB) 规范上限。 */
export function computeGlbTotalLength(
  jsonPaddedLength: number,
  binPaddedLength: number,
): number {
  const totalLength =
    12 + 8 + jsonPaddedLength + (binPaddedLength > 0 ? 8 + binPaddedLength : 0);
  if (
    !Number.isSafeInteger(totalLength) ||
    totalLength <= 0 ||
    totalLength > MAX_GLB_UINT32_BYTES
  ) {
    throw new RangeError("GLB 封包总字节数超出 4 GiB (uint32) 规范上限");
  }
  return totalLength;
}

/**
 * 将 glTF 2.0 JSON 文档与二进制顶点/骨骼缓冲区按规范 4 字节对齐封装为单文件 .glb。
 * @param gltfJson glTF 2.0 根对象。
 * @param binPayload 顶点、法线、UV、蒙皮权重与关键帧二进制缓冲。
 * @returns 标准 .glb 二进制 Buffer。
 */
export function packGlbBinary(
  gltfJson: Readonly<Record<string, unknown>>,
  binPayload: Buffer,
): Buffer {
  const jsonRaw = Buffer.from(JSON.stringify(gltfJson), "utf8");
  const jsonPadded = padBuffer4(jsonRaw, 0x20);
  const binPadded = padBuffer4(binPayload, 0x00);

  const hasBin = binPadded.length > 0;
  const totalLength = computeGlbTotalLength(
    jsonPadded.length,
    binPadded.length,
  );

  const header = Buffer.alloc(12);
  header.writeUInt32LE(GLB_MAGIC, 0);
  header.writeUInt32LE(GLB_VERSION, 4);
  header.writeUInt32LE(totalLength, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonPadded.length, 0);
  jsonHeader.writeUInt32LE(CHUNK_JSON, 4);

  if (!hasBin) {
    return Buffer.concat([header, jsonHeader, jsonPadded]);
  }

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binPadded.length, 0);
  binHeader.writeUInt32LE(CHUNK_BIN, 4);

  return Buffer.concat([header, jsonHeader, jsonPadded, binHeader, binPadded]);
}
