/**
 * @file `#TA#` 透传元数据（`Map` / `Uint8Array` / `MsgPackExt`）的 JSON 无损序列化与存量 `{}` 自愈还原层。
 */
import type { TaPreservedMeta } from './lineup-types';
import { bytesToHex, hexToBytes } from './ta-baseline-sample';
import { MsgPackExt } from './ta-msgpack';
import type { MsgPackKey, MsgPackValue } from './ta-msgpack';

const MAX_MSGPACK_DEPTH = 32;
const EVEN_HEX_RE = /^(?:[0-9a-fA-F]{2}){0,2048}$/;

interface TaggedJsonMap {
  readonly __mp: 'map';
  readonly entries: ReadonlyArray<readonly [MsgPackKey, unknown]>;
}

interface TaggedJsonBin {
  readonly __mp: 'bin';
  readonly hex: string;
}

interface TaggedJsonExt {
  readonly __mp: 'ext';
  readonly type: number;
  readonly hex: string;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * 将任意 MessagePack AST 值递归转换为 `JSON.stringify` 100% 无损保留的可序列化结构。
 * @param value 解码产出的原始 MsgPack 值。
 * @param depth 当前递归嵌套深度（上限 32 层）。
 * @returns 纯 JSON 安全值。
 */
export function serializeMsgPackForJson(value: unknown, depth = 0): unknown {
  if (depth > MAX_MSGPACK_DEPTH) {
    throw new RangeError('阵容透传元数据嵌套深度超出安全上限');
  }
  if (
    value === null ||
    value === undefined ||
    typeof value === 'boolean' ||
    typeof value === 'string'
  ) {
    return value ?? null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (value instanceof Uint8Array) {
    return { __mp: 'bin', hex: bytesToHex(value) } satisfies TaggedJsonBin;
  }
  if (value instanceof MsgPackExt) {
    return { __mp: 'ext', type: value.type, hex: bytesToHex(value.data) } satisfies TaggedJsonExt;
  }
  if (value instanceof Map) {
    const entries: Array<readonly [MsgPackKey, unknown]> = [];
    for (const [k, v] of value.entries()) {
      const safeKey: MsgPackKey = typeof k === 'number' || typeof k === 'string' ? k : String(k);
      entries.push([safeKey, serializeMsgPackForJson(v, depth + 1)]);
    }
    return { __mp: 'map', entries } satisfies TaggedJsonMap;
  }
  if (Array.isArray(value)) {
    return value.map((item) => serializeMsgPackForJson(item, depth + 1));
  }
  if (isPlainRecord(value)) {
    if (value.__mp === 'map' || value.__mp === 'bin' || value.__mp === 'ext') return value;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) out[k] = serializeMsgPackForJson(v, depth + 1);
    }
    return out;
  }
  return null;
}

/**
 * 将经 `localStorage` / `JSON.parse` 往返后的值无损还原为 MessagePack AST 值；
 * 同时自动自愈历史版本中因直接 `JSON.stringify(Map)` 退化成的普通 `{}` 对象。
 * @param value JSON 反序列化或内存中的透传值。
 * @param depth 当前递归嵌套深度（上限 32 层）。
 * @returns 可安全送入 `encodeMsgPack` 的合法 `MsgPackValue`。
 */
export function deserializeJsonToMsgPack(value: unknown, depth = 0): MsgPackValue {
  if (depth > MAX_MSGPACK_DEPTH) {
    throw new RangeError('阵容透传元数据嵌套深度超出安全上限');
  }
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (value instanceof Uint8Array || value instanceof MsgPackExt) return value;
  if (value instanceof Map) {
    const copy = new Map<MsgPackKey, MsgPackValue>();
    for (const [k, v] of value.entries()) {
      const key: MsgPackKey = typeof k === 'number' || typeof k === 'string' ? k : String(k);
      copy.set(key, deserializeJsonToMsgPack(v, depth + 1));
    }
    return copy;
  }
  if (Array.isArray(value)) {
    return value.map((item) => deserializeJsonToMsgPack(item, depth + 1));
  }
  if (isPlainRecord(value)) {
    if (value.__mp === 'bin' && typeof value.hex === 'string') {
      return hexToBytes(value.hex);
    }
    if (value.__mp === 'ext' && typeof value.type === 'number' && typeof value.hex === 'string') {
      return new MsgPackExt(value.type, hexToBytes(value.hex));
    }
    if (value.__mp === 'map' && Array.isArray(value.entries)) {
      const map = new Map<MsgPackKey, MsgPackValue>();
      for (const pair of value.entries) {
        if (!Array.isArray(pair) || pair.length < 2) continue;
        const rawKey = pair[0];
        const key: MsgPackKey =
          typeof rawKey === 'number' || typeof rawKey === 'string' ? rawKey : String(rawKey);
        map.set(key, deserializeJsonToMsgPack(pair[1], depth + 1));
      }
      return map;
    }
    const fallbackMap = new Map<MsgPackKey, MsgPackValue>();
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined) continue;
      const key: MsgPackKey = /^-?\d+$/.test(k) ? Number(k) : k;
      fallbackMap.set(key, deserializeJsonToMsgPack(v, depth + 1));
    }
    return fallbackMap;
  }
  return null;
}

/**
 * 校验并清洗导入文档中的 `taPreservedMeta`；结构损坏、非法十六进制或超深嵌套时静默剥离回退 `undefined`。
 * @param raw 原始透传元数据字段。
 * @returns 安全可用的 `TaPreservedMeta` 或 `undefined`。
 */
export function sanitizeTaPreservedMeta(raw: unknown): TaPreservedMeta | undefined {
  if (!isPlainRecord(raw)) return undefined;
  const { version, sceneId, extType, extBytesHex, revision } = raw;
  if (
    !Number.isInteger(version) ||
    !Number.isInteger(sceneId) ||
    !Number.isInteger(extType) ||
    (extType as number) < -128 ||
    (extType as number) > 127 ||
    !Number.isInteger(revision) ||
    typeof extBytesHex !== 'string' ||
    !EVEN_HEX_RE.test(extBytesHex)
  ) {
    return undefined;
  }
  try {
    let onmyojiTail: readonly unknown[] | undefined;
    if (raw.onmyojiTail !== undefined) {
      if (!Array.isArray(raw.onmyojiTail) || raw.onmyojiTail.length > 32) return undefined;
      for (const item of raw.onmyojiTail) deserializeJsonToMsgPack(item, 1);
      onmyojiTail = raw.onmyojiTail;
    }
    let slotTails: ReadonlyArray<readonly unknown[]> | undefined;
    if (raw.slotTails !== undefined) {
      if (!Array.isArray(raw.slotTails) || raw.slotTails.length > 5) return undefined;
      for (const row of raw.slotTails) {
        if (!Array.isArray(row) || row.length > 32) return undefined;
        for (const item of row) deserializeJsonToMsgPack(item, 2);
      }
      slotTails = raw.slotTails as ReadonlyArray<readonly unknown[]>;
    }
    let extraTopEntries: ReadonlyArray<readonly [number, unknown]> | undefined;
    if (raw.extraTopEntries !== undefined) {
      if (!Array.isArray(raw.extraTopEntries) || raw.extraTopEntries.length > 32) return undefined;
      const cleanEntries: Array<readonly [number, unknown]> = [];
      for (const pair of raw.extraTopEntries) {
        if (!Array.isArray(pair) || pair.length !== 2 || !Number.isInteger(pair[0])) {
          return undefined;
        }
        deserializeJsonToMsgPack(pair[1], 1);
        cleanEntries.push([pair[0] as number, pair[1]]);
      }
      extraTopEntries = cleanEntries;
    }
    return {
      version: version as number,
      sceneId: sceneId as number,
      extType: extType as number,
      extBytesHex,
      revision: revision as number,
      ...(extraTopEntries ? { extraTopEntries } : {}),
      ...(onmyojiTail ? { onmyojiTail } : {}),
      ...(slotTails ? { slotTails } : {}),
    };
  } catch {
    return undefined;
  }
}
