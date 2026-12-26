/**
 * @file `#TA#` 透传元数据（`Map` / `Uint8Array` / `MsgPackExt`）的 JSON 无损序列化与存量 `{}` 自愈还原层。
 */
import { bytesToHex, hexToBytes } from './ta-baseline-sample';
import { MsgPackExt } from './ta-msgpack';
import type { MsgPackKey, MsgPackValue } from './ta-msgpack';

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
 * @returns 纯 JSON 安全值。
 */
export function serializeMsgPackForJson(value: unknown): unknown {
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
      entries.push([safeKey, serializeMsgPackForJson(v)]);
    }
    return { __mp: 'map', entries } satisfies TaggedJsonMap;
  }
  if (Array.isArray(value)) {
    return value.map(serializeMsgPackForJson);
  }
  if (isPlainRecord(value)) {
    if (value.__mp === 'map' || value.__mp === 'bin' || value.__mp === 'ext') return value;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) out[k] = serializeMsgPackForJson(v);
    }
    return out;
  }
  return null;
}

/**
 * 将经 `localStorage` / `JSON.parse` 往返后的值无损还原为 MessagePack AST 值；
 * 同时自动自愈历史版本中因直接 `JSON.stringify(Map)` 退化成的普通 `{}` 对象。
 * @param value JSON 反序列化或内存中的透传值。
 * @returns 可安全送入 `encodeMsgPack` 的合法 `MsgPackValue`。
 */
export function deserializeJsonToMsgPack(value: unknown): MsgPackValue {
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (value instanceof Uint8Array || value instanceof MsgPackExt) return value;
  if (value instanceof Map) {
    const copy = new Map<MsgPackKey, MsgPackValue>();
    for (const [k, v] of value.entries()) {
      const key: MsgPackKey = typeof k === 'number' || typeof k === 'string' ? k : String(k);
      copy.set(key, deserializeJsonToMsgPack(v));
    }
    return copy;
  }
  if (Array.isArray(value)) {
    return value.map(deserializeJsonToMsgPack);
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
        map.set(key, deserializeJsonToMsgPack(pair[1]));
      }
      return map;
    }
    const fallbackMap = new Map<MsgPackKey, MsgPackValue>();
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined) continue;
      const key: MsgPackKey = /^-?\d+$/.test(k) ? Number(k) : k;
      fallbackMap.set(key, deserializeJsonToMsgPack(v));
    }
    return fallbackMap;
  }
  return null;
}
