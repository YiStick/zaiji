/** @file `#TA#` 透传元数据（`Map` / `Uint8Array` / `MsgPackExt`）的 JSON 无损序列化、同构节点限额与存量 `{}` 自愈还原层。 */
import type { TaPreservedMeta } from './lineup-types';
import { bytesToHex, hexToBytes } from './ta-baseline-sample';
import { MAX_MSGPACK_NODES, MsgPackExt } from './ta-msgpack';
import type { MsgPackKey, MsgPackValue } from './ta-msgpack';

const MAX_MSGPACK_DEPTH = 32;
const EVEN_HEX_RE = /^(?:[0-9a-fA-F]{2}){0,2048}$/;

/** 递归序列化/反序列化共享的节点预算计数器（与 `decodeMsgPack` 严格同构：Map 每项按 2 节点计）。 */
interface NodeBudget {
  nodes: number;
}

const isPlainRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isValidInt8 = (v: unknown): v is number =>
  Number.isInteger(v) && (v as number) >= -128 && (v as number) <= 127;
const isEvenHex = (v: unknown): v is string => typeof v === 'string' && EVEN_HEX_RE.test(v);
const toKey = (rk: unknown): MsgPackKey =>
  typeof rk === 'number' || typeof rk === 'string' ? rk : String(rk);

/** 扣减节点预算，超出 `MAX_MSGPACK_NODES` 时立即抛出 `RangeError`。 */
function consumeNode(budget: NodeBudget, extra = 1): void {
  budget.nodes += extra;
  if (budget.nodes > MAX_MSGPACK_NODES) {
    throw new RangeError('阵容透传元数据节点总数超出安全上限');
  }
}

/** 内部递归将 MsgPack 值转换为无损 JSON 值，并对 Map/对象同步计量键节点。 */
function serializeInner(value: unknown, depth: number, budget: NodeBudget): unknown {
  if (depth > MAX_MSGPACK_DEPTH) throw new RangeError('阵容透传元数据嵌套深度超出安全上限');
  consumeNode(budget);
  if (value == null || typeof value === 'boolean' || typeof value === 'string')
    return value ?? null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (value instanceof Uint8Array) return { __mp: 'bin', hex: bytesToHex(value) };
  if (value instanceof MsgPackExt)
    return { __mp: 'ext', type: value.type, hex: bytesToHex(value.data) };
  if (value instanceof Map) {
    consumeNode(budget, value.size);
    const entries = [...value.entries()].map(
      ([k, v]) => [toKey(k), serializeInner(v, depth + 1, budget)] as const,
    );
    return { __mp: 'map', entries };
  }
  if (Array.isArray(value)) return value.map((item) => serializeInner(item, depth + 1, budget));
  if (isPlainRecord(value)) {
    if (value.__mp === 'bin' && isEvenHex(value.hex)) return { __mp: 'bin', hex: value.hex };
    if (value.__mp === 'ext' && isValidInt8(value.type) && isEvenHex(value.hex)) {
      return { __mp: 'ext', type: value.type, hex: value.hex };
    }
    if (value.__mp === 'map' && Array.isArray(value.entries)) {
      consumeNode(budget, value.entries.length);
      const entries: Array<readonly [MsgPackKey, unknown]> = [];
      for (const p of value.entries) {
        if (Array.isArray(p) && p.length >= 2) {
          entries.push([toKey(p[0]), serializeInner(p[1], depth + 1, budget)]);
        }
      }
      return { __mp: 'map', entries };
    }
    const rawEntries = Object.entries(value);
    consumeNode(budget, rawEntries.length);
    const out: Record<string, unknown> = {};
    for (const [k, v] of rawEntries) {
      if (v !== undefined) out[k] = serializeInner(v, depth + 1, budget);
    }
    return out;
  }
  return null;
}

/** 内部递归将 JSON 还原为 MsgPack AST 值，键与值节点消耗与 `decodeMsgPack` 100% 同构。 */
function deserializeInner(value: unknown, depth: number, budget: NodeBudget): MsgPackValue {
  if (depth > MAX_MSGPACK_DEPTH) throw new RangeError('阵容透传元数据嵌套深度超出安全上限');
  consumeNode(budget);
  if (value == null) return null;
  if (typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (value instanceof Uint8Array || value instanceof MsgPackExt) return value;
  if (value instanceof Map) {
    consumeNode(budget, value.size);
    const copy = new Map<MsgPackKey, MsgPackValue>();
    for (const [k, v] of value.entries())
      copy.set(toKey(k), deserializeInner(v, depth + 1, budget));
    return copy;
  }
  if (Array.isArray(value)) return value.map((item) => deserializeInner(item, depth + 1, budget));
  if (isPlainRecord(value)) {
    if (value.__mp === 'bin') {
      if (!isEvenHex(value.hex)) throw new RangeError('阵容透传二进制字段十六进制非法');
      return hexToBytes(value.hex);
    }
    if (value.__mp === 'ext') {
      if (!isValidInt8(value.type) || !isEvenHex(value.hex)) {
        throw new RangeError('阵容透传扩展字段类型或十六进制非法');
      }
      return new MsgPackExt(value.type, hexToBytes(value.hex));
    }
    if (value.__mp === 'map' && Array.isArray(value.entries)) {
      consumeNode(budget, value.entries.length);
      const map = new Map<MsgPackKey, MsgPackValue>();
      for (const p of value.entries) {
        if (Array.isArray(p) && p.length >= 2) {
          map.set(toKey(p[0]), deserializeInner(p[1], depth + 1, budget));
        }
      }
      return map;
    }
    const rawEntries = Object.entries(value);
    consumeNode(budget, rawEntries.length);
    const fallbackMap = new Map<MsgPackKey, MsgPackValue>();
    for (const [k, v] of rawEntries) {
      if (v !== undefined) {
        fallbackMap.set(/^-?\d+$/.test(k) ? Number(k) : k, deserializeInner(v, depth + 1, budget));
      }
    }
    return fallbackMap;
  }
  return null;
}

/** 将任意 MessagePack AST 值递归转换为 `JSON.stringify` 无损保留的可序列化结构（单参签名直接兼容 `.map(...)`）。 */
export function serializeMsgPackForJson(value: unknown): unknown {
  return serializeInner(value, 0, { nodes: 0 });
}

/** 将经 `localStorage` / `JSON.parse` 往返后的值无损还原为 MessagePack AST 值（单参签名直接兼容 `.map(...)`）。 */
export function deserializeJsonToMsgPack(value: unknown): MsgPackValue {
  return deserializeInner(value, 0, { nodes: 0 });
}

/** 校验、同构节点限额并深拷贝导入文档中的 `taPreservedMeta`；结构损坏或超预算时回退 `undefined`。 */
export function sanitizeTaPreservedMeta(raw: unknown): TaPreservedMeta | undefined {
  if (!isPlainRecord(raw)) return undefined;
  const { version, sceneId, extType, extBytesHex, revision } = raw;
  if (
    !Number.isInteger(version) ||
    !Number.isInteger(sceneId) ||
    !isValidInt8(extType) ||
    !Number.isInteger(revision) ||
    !isEvenHex(extBytesHex)
  ) {
    return undefined;
  }
  try {
    const rb: NodeBudget = { nodes: 0 };
    const cb: NodeBudget = { nodes: 0 };
    const cloneNode = (item: unknown, d: number) => (
      deserializeInner(item, d, rb),
      serializeInner(item, d, cb)
    );
    let onmyojiTail: readonly unknown[] | undefined;
    if (raw.onmyojiTail !== undefined) {
      if (!Array.isArray(raw.onmyojiTail) || raw.onmyojiTail.length > 32) return undefined;
      onmyojiTail = raw.onmyojiTail.map((item) => cloneNode(item, 1));
    }
    let slotTails: ReadonlyArray<readonly unknown[]> | undefined;
    if (raw.slotTails !== undefined) {
      if (!Array.isArray(raw.slotTails) || raw.slotTails.length > 5) return undefined;
      const rows: Array<readonly unknown[]> = [];
      for (const row of raw.slotTails) {
        if (!Array.isArray(row) || row.length > 32) return undefined;
        rows.push(row.map((item) => cloneNode(item, 2)));
      }
      slotTails = rows;
    }
    let extraTopEntries: ReadonlyArray<readonly [number, unknown]> | undefined;
    if (raw.extraTopEntries !== undefined) {
      if (!Array.isArray(raw.extraTopEntries) || raw.extraTopEntries.length > 32) return undefined;
      const entries: Array<readonly [number, unknown]> = [];
      for (const p of raw.extraTopEntries) {
        if (!Array.isArray(p) || p.length !== 2 || !Number.isInteger(p[0])) return undefined;
        entries.push([p[0] as number, cloneNode(p[1], 1)]);
      }
      extraTopEntries = entries;
    }
    return {
      version: version as number,
      sceneId: sceneId as number,
      extType,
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
