/** @file PR-04A 正反双极回归测试（二）：#TA# 4+散件与 v5 零占位符、SP 实机 awake=1 反推、同构节点预算与深拷贝。 */
import { describe, expect, it } from 'vitest';
import { createBuiltinLineupDocuments } from '../src/features/lineup-configurations/data/lineup-builtins';
import { deriveSoulRequirementFromEquipped } from '../src/features/lineup-configurations/model/lineup-bridge-soul';
import { createDefaultSoulRequirement } from '../src/features/lineup-configurations/model/lineup-constants';
import {
  decodeTaLongCode,
  encodeTaLongCode,
} from '../src/features/lineup-configurations/model/ta-long-codec';
import { bytesToBase64 } from '../src/features/lineup-configurations/model/ta-long-mapping';
import {
  MAX_MSGPACK_NODES,
  decodeMsgPack,
  encodeMsgPack,
  type MsgPackValue,
} from '../src/features/lineup-configurations/model/ta-msgpack';
import {
  deserializeJsonToMsgPack,
  sanitizeTaPreservedMeta,
  serializeMsgPackForJson,
} from '../src/features/lineup-configurations/model/ta-preserved-serde';
import {
  decodeTaSoulConfig,
  encodeTaSoulConfig,
  expandTaSuitId,
} from '../src/features/lineup-configurations/model/ta-soul-mapping';
import { deflateZlib } from '../src/features/lineup-configurations/model/zlib-deflate';
import { sanitizeLineupDocument } from '../src/features/lineup-configurations/services/lineup-document-validator';
import { REAL_MACHINE_TA_SOUL_SLOT_SAMPLES } from './fixtures/real-machine/lineup-and-rule-samples';

describe('PR-04A（二）— #TA# 4+散件与模式隔离、SP awake=1 反推与同构 MsgPack 节点预算', () => {
  it('[H-18 & M-20] #TA# 4+散件与 broken/boss2 往返不串扰，SP awake=1 保留阈值而未觉醒 SSR 不误套', () => {
    expect(expandTaSuitId(0)).toBe('');
    expect(expandTaSuitId(-1)).toBe('');

    const fourBroken = decodeTaSoulConfig(
      REAL_MACHINE_TA_SOUL_SLOT_SAMPLES.fourPlusBrokenRawConfig,
    );
    expect([fourBroken.pattern, fourBroken.mainSetId, fourBroken.subSetId]).toEqual([
      '4+2',
      '300019',
      null,
    ]);

    const v5ZeroSub = decodeTaSoulConfig(
      REAL_MACHINE_TA_SOUL_SLOT_SAMPLES.v5ZeroSubArraysRawConfig,
    );
    expect([
      v5ZeroSub.pattern,
      v5ZeroSub.mainSetId,
      v5ZeroSub.subSetId,
      v5ZeroSub.thirdSetId,
    ]).toEqual(['4+2', '300019', null, null]);

    const [s0, s1, s2] = REAL_MACHINE_TA_SOUL_SLOT_SAMPLES.v5SingleFourSetWithZeroPlaceholders;
    const v5Suits: MsgPackValue[] = [[...s0], s1, s2];
    const v5ScalarZeros = decodeTaSoulConfig([1, 1, 1, [], v5Suits, null, []]);
    expect([v5ScalarZeros.pattern, v5ScalarZeros.mainSetId, v5ScalarZeros.subSetId]).toEqual([
      '4+2',
      '300019',
      null,
    ]);

    /** broken / boss2 携带历史残留 mainSetId 时重编码再解码保持原 pattern，不突变为 4+2。 */
    const brokenWithStaleMain = decodeTaSoulConfig(
      encodeTaSoulConfig({
        ...createDefaultSoulRequirement(),
        enabled: true,
        pattern: 'broken',
        mainSetId: '300076',
        subSetId: '300010',
      }),
    );
    expect([brokenWithStaleMain.pattern, brokenWithStaleMain.mainSetId]).toEqual(['broken', null]);

    const bossWithStaleMain = decodeTaSoulConfig(
      encodeTaSoulConfig({
        ...createDefaultSoulRequirement(),
        enabled: true,
        pattern: 'boss2',
        mainSetId: '300076',
        subSetId: '300050',
      }),
    );
    expect([
      bossWithStaleMain.pattern,
      bossWithStaleMain.mainSetId,
      bossWithStaleMain.subSetId,
    ]).toEqual(['boss2', null, '300050']);

    const mixedSouls = [
      { uid: '1', suitId: 300019, equipId: 110006, baseAttrs: { attackAdditionVal: 486 } },
      { uid: '2', suitId: 300019, equipId: 120006, baseAttrs: { speedAdditionVal: 57 } },
      { uid: '3', suitId: 300019, equipId: 130006 },
      { uid: '4', suitId: 300019, equipId: 140006 },
      { uid: '5', suitId: 300010, equipId: 150006 },
      { uid: '6', suitId: 300030, equipId: 160006, baseAttrs: { critRateAdditionVal: 0.55 } },
    ];
    const unawakenedSsr = deriveSoulRequirementFromEquipped(mixedSouls, {
      heroId: 330,
      star: 6,
      level: 40,
      awake: 0,
    });
    expect([unawakenedSsr.pattern, unawakenedSsr.mainSetId, unawakenedSsr.subSetId]).toEqual([
      '4+2',
      '300019',
      null,
    ]);
    expect(unawakenedSsr.bounds).toEqual([]);

    /** 2 普通套 + 4 散件推导为纯散件且清空 subSetId，实机 SP awake=1 仍推导速度约束。 */
    const rainbowBroken = deriveSoulRequirementFromEquipped(
      [
        { uid: '1', suitId: 300030, equipId: 110006 },
        { uid: '2', suitId: 300030, equipId: 120006, baseAttrs: { speedAdditionVal: 57 } },
        { uid: '3', suitId: 300010, equipId: 130006 },
        { uid: '4', suitId: 300019, equipId: 140006 },
        { uid: '5', suitId: 300022, equipId: 150006 },
        { uid: '6', suitId: 300048, equipId: 160006 },
      ],
      { heroId: 348, star: 6, level: 40, awake: 1 },
    );
    expect([rainbowBroken.pattern, rainbowBroken.mainSetId, rainbowBroken.subSetId]).toEqual([
      'broken',
      null,
      null,
    ]);
    expect(rainbowBroken.bounds.some((b) => b.stat === 'speed')).toBe(true);
  });

  it('[M-11] MsgPack 16384 同构节点预算、.map 单参兼容与白名单深拷贝', () => {
    const bombPayload = Array.from({ length: MAX_MSGPACK_NODES + 500 }, () => new Map());
    const bombBytes = encodeMsgPack(bombPayload);
    expect(() => decodeMsgPack(bombBytes)).toThrow('节点总数超出安全上限');
    const bombTaCode = `#TA#${bytesToBase64(deflateZlib(bombBytes), false)}`;
    expect(() => decodeTaLongCode(bombTaCode)).toThrow('节点总数超出安全上限');

    const fakeHeader = new Uint8Array([0xdd, 0x00, 0x01, 0x86, 0xa0, 0x00]);
    expect(() => decodeMsgPack(fakeHeader)).toThrow('节点总数超出安全上限');

    /** JSON 态 __mp='map' 9000 对键值按 1+18000 同构计量，防止放行后重编码长码自锁。 */
    expect(
      sanitizeTaPreservedMeta({
        version: 5,
        sceneId: 1,
        extType: 42,
        extBytesHex: 'aabb',
        revision: 1,
        extraTopEntries: [
          [99, { __mp: 'map', entries: Array.from({ length: 9000 }, (_, i) => [i, 1]) }],
        ],
      }),
    ).toBeUndefined();

    /** .map(serializeMsgPackForJson / deserializeJsonToMsgPack) 第 32 项（index=31）浅嵌套不误触发深度超限。 */
    const tail32 = Array.from({ length: 32 }, (_, idx) => (idx === 31 ? [[1]] : idx));
    const jsonTail = tail32.map(serializeMsgPackForJson);
    expect(jsonTail.map(deserializeJsonToMsgPack)[31]).toEqual([[1]]);

    const builtin = structuredClone(createBuiltinLineupDocuments()[1]);
    const withTail = sanitizeLineupDocument({
      ...builtin,
      variants: [
        {
          ...builtin.variants[0],
          taPreservedMeta: {
            version: 5,
            sceneId: 1,
            extType: 42,
            extBytesHex: '0011',
            revision: 1,
            onmyojiTail: tail32,
          },
        },
      ],
    })!;
    expect(() => decodeTaLongCode(encodeTaLongCode(withTail).code)).not.toThrow();

    const mutableSkills = builtin.variants[0].slots[0].skills as number[];
    const cleaned = sanitizeLineupDocument(builtin)!;
    mutableSkills[0] = 999;
    expect(cleaned.variants[0].slots[0].skills[0]).not.toBe(999);
  });
});
