/**
 * @file 阵容配置官方阵容码引擎单元测试：覆盖纯 TS zlib/MsgPack、#TA# 实证样本往返、|TA| 清洗反查与非官方码安全容错。
 */
import { deflateRawSync, deflateSync, inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  cleanOfficialShortCode,
  detectLineupCodeKind,
  parseLineupCode,
} from '../src/features/lineup-configurations/model/lineup-code';
import {
  base64ToBytes,
  bytesToBase64,
} from '../src/features/lineup-configurations/model/ta-base64';
import {
  createVerifiedBaselineTaSample,
  decodeTaLongCode,
  encodeTaLongCode,
} from '../src/features/lineup-configurations/model/ta-long-codec';
import {
  MsgPackExt,
  decodeMsgPack,
  encodeMsgPack,
} from '../src/features/lineup-configurations/model/ta-msgpack';
import type {
  MsgPackKey,
  MsgPackValue,
} from '../src/features/lineup-configurations/model/ta-msgpack';
import { deflateRaw, deflateZlib } from '../src/features/lineup-configurations/model/zlib-deflate';
import { inflateRaw, inflateZlib } from '../src/features/lineup-configurations/model/zlib-inflate';

describe('纯 TypeScript zlib 与 MessagePack 互操作', () => {
  it('纯 TS zlib 与 Node 原生 node:zlib（含动态哈夫曼流）完全互通', () => {
    const sample = new TextEncoder().encode(
      '阴阳师阵容助手 #TA# 离线编解码测试：破势狂骨海月隐念荒骷髅鬼灵歌伎'.repeat(12),
    );
    expect(inflateZlib(new Uint8Array(deflateSync(sample)))).toEqual(sample);
    expect(new Uint8Array(inflateSync(deflateZlib(sample)))).toEqual(sample);
    expect(inflateRaw(new Uint8Array(deflateRawSync(sample)))).toEqual(sample);
    expect(inflateRaw(deflateRaw(sample))).toEqual(sample);
  });

  it('MessagePack 支持整数键 Map、extType=42 扩展类型、浮点与负整数往返', () => {
    const ext = new MsgPackExt(
      42,
      new Uint8Array([0x5a, 0xba, 0xf8, 0x98, 0xd6, 0xdd, 0x76, 0x68, 0x24, 0xb8, 0x50, 0x4d]),
    );
    const payload = new Map<MsgPackKey, MsgPackValue>([
      [1, 3],
      [4, '测试阵容'],
      [8, ext],
      [9, -15],
      [10, 128.75],
      [11, [null, true, false, 300075]],
    ]);
    const map = decodeMsgPack(encodeMsgPack(payload)) as Map<MsgPackKey, MsgPackValue>;
    expect(map.get(1)).toBe(3);
    expect(map.get(4)).toBe('测试阵容');
    expect(map.get(9)).toBe(-15);
    expect(map.get(10)).toBeCloseTo(128.75);
    const decodedExt = map.get(8) as MsgPackExt;
    expect(decodedExt.type).toBe(42);
    expect(decodedExt.data).toEqual(ext.data);
  });
});

describe('#TA# 官方离线长码双向编解码', () => {
  it('无损解包实证 219B 基线 #TA# 样本，并校验阴阳师技能与 5 式神套装映射', () => {
    const sample = createVerifiedBaselineTaSample();
    const decoded = decodeTaLongCode(sample);
    expect(decoded.rawByteLength).toBe(219);
    expect(decoded.document.title).toBe('测试');
    const variant = decoded.document.variants[0];
    expect(variant.onmyoji.roleId).toBe(10);
    expect(variant.onmyoji.skillIds).toEqual([1004, 1011]);
    expect(variant.onmyoji.skillLevels).toEqual({ 1004: 5, 1011: 5 });
    expect(variant.slots.map((s) => s.heroId)).toEqual([233, 268, 324, 356, 383]);
    expect(variant.slots.map((s) => s.soul.mainSetId)).toEqual([
      '300075',
      '300076',
      '300049',
      '300031',
      '300029',
    ]);
    expect(variant.slots[0].soul.twoPieceEffect).toBe(0);
    expect(variant.slots[0].soul.main6).toEqual(['crit', 'critDamage']);
    expect(decoded.preservedMeta.extType).toBe(42);
    expect(decoded.preservedMeta.extBytesHex).toBe('5abaf898d6dd766824b8504d');
  });

  it('导入真实 #TA# 样本改写后重编码，透传未知顶层键并可被原生 zlib 还原', () => {
    const rawSample = createVerifiedBaselineTaSample();
    const unpacked = decodeMsgPack(inflateZlib(base64ToBytes(rawSample.slice(4)))) as Map<
      MsgPackKey,
      MsgPackValue
    >;
    unpacked.set(99, 'future-ext-flag');
    const first = decodeTaLongCode(`#TA#${bytesToBase64(deflateZlib(encodeMsgPack(unpacked)))}`);
    const v0 = first.document.variants[0];
    const editedSlot0 = {
      ...v0.slots[0],
      heroId: 591,
      star: 6,
      level: 40,
      skills: [5, 5, 5] as const,
      soul: {
        ...v0.slots[0].soul,
        pattern: '4+2' as const,
        mainSetId: '300086',
        subSetId: '300077',
        twoPieceEffect: null,
        bounds: [
          { stat: 'speed' as const, min: 146, max: 152 },
          { stat: 'crit' as const, min: 100, max: null },
        ],
        extra: { attackFlat: 840, critDamage: 120 },
      },
    };
    const encoded = encodeTaLongCode({
      ...first.document,
      title: '魂王改写测试',
      summary: '离线重编码验证',
      variants: [{ ...v0, slots: [editedSlot0, ...v0.slots.slice(1)] }],
    });
    expect(encoded.code.startsWith('#TA#')).toBe(true);
    expect(encoded.unsupportedByTaFields).toContain('单边属性区间（仅下限或仅上限）');
    const reparsedMap = decodeMsgPack(
      new Uint8Array(inflateSync(base64ToBytes(encoded.code.slice(4)))),
    ) as Map<MsgPackKey, MsgPackValue>;
    expect(reparsedMap.get(99)).toBe('future-ext-flag');
    expect((reparsedMap.get(8) as MsgPackExt).type).toBe(42);
    const second = decodeTaLongCode(encoded.code);
    expect(second.document.title).toBe('魂王改写测试');
    expect(second.document.variants[0].slots[0].heroId).toBe(591);
    expect(second.document.variants[0].slots[0].soul.subSetId).toBe('300077');
    expect(second.document.variants[0].slots[0].soul.bounds).toEqual([
      { stat: 'speed', min: 146, max: 152 },
    ]);
    expect(second.document.variants[0].slots[0].soul.extra.attackFlat).toBe(840);
  });
});

describe('官方阵容码统一入口：|TA| 清洗反查与非官方/畸形码防护', () => {
  it('自动清洗杂字符 |TA| / |TACB| 文字码并支持推荐库反查与未命中结构化提示', () => {
    expect(cleanOfficialShortCode('  魂王18s：\n｜TA｜1D7E6E0066D320381E65F3A643F0EB68  ')).toBe(
      '|TA|1d7e6e0066d320381e65f3a643f0eb68',
    );
    expect(cleanOfficialShortCode('阵容码：|TACB|1_6AC9F08087AD4664088EF19A')).toBe(
      '|TACB|1_6ac9f08087ad4664088ef19a',
    );
    const hit = parseLineupCode('  |TA|1d7e6e0066d320381e65f3a643f0eb68 ', {
      recommendations: [
        {
          id: 'lineup-721aa0f7',
          title: '魂王18-19S',
          schemeCode: '|TA|1d7e6e0066d320381e65f3a643f0eb68',
        },
      ],
    });
    expect(hit.ok && hit.kind === 'ta-short' && hit.matched?.title).toBe('魂王18-19S');
    const miss = parseLineupCode('|TA|ca2a4e7eef2000160591a6f556778122');
    expect(miss.ok && miss.kind === 'ta-short' && miss.matched).toBeNull();
    if (miss.ok && miss.kind === 'ta-short') {
      expect(miss.cloudShortCodeNotice).toContain('未收录该码');
      expect(miss.cloudShortCodeNotice).toContain('云端索引码');
    }
  });

  it('仅识别游戏官方 #TA# / |TA| / |TACB|，旧 ZJ1:、JSON 与畸形输入均安全报错不崩溃', () => {
    expect(detectLineupCodeKind(createVerifiedBaselineTaSample())).toBe('ta-long');
    expect(detectLineupCodeKind('|TA|ca2a4e7eef2000160591a6f556778122')).toBe('ta-short');
    expect(detectLineupCodeKind('ZJ1:eJxLSS0uUQAABZcB2g')).toBe('unknown');
    expect(parseLineupCode('   ').ok).toBe(false);
    expect(parseLineupCode('#TA#AAAAAAAAAAAAAAAAAAAAAAAAAAAA').ok).toBe(false);
    const zjRes = parseLineupCode('ZJ1:invalid_corrupted_payload');
    expect(zjRes.ok).toBe(false);
    if (!zjRes.ok) expect(zjRes.error).toContain('|TA|');
    expect(parseLineupCode('{"bad":true}').ok).toBe(false);
    expect(parseLineupCode('无关文本').ok).toBe(false);
  });
});
