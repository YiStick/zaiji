/** @file 覆盖预设转阵容、#TA# 御魂/槽位/长码编解码全部空值、非法载荷与回退分支。 */
import { describe, expect, it } from 'vitest';
import { convertPresetToLineupDocument } from '../src/features/lineup-configurations/model/lineup-bridge-preset';
import * as lcConst from '../src/features/lineup-configurations/model/lineup-constants';
import {
  decodeTaLongCode,
  encodeTaLongCode,
} from '../src/features/lineup-configurations/model/ta-long-codec';
import * as taMap from '../src/features/lineup-configurations/model/ta-long-mapping';
import { encodeMsgPack } from '../src/features/lineup-configurations/model/ta-msgpack';
import type {
  MsgPackKey,
  MsgPackValue,
} from '../src/features/lineup-configurations/model/ta-msgpack';
import * as taSoul from '../src/features/lineup-configurations/model/ta-soul-mapping';
import { deflateZlib } from '../src/features/lineup-configurations/model/zlib-deflate';
import type { AccountSnapshot } from '../src/shared/types/account-types';
import type { TeamPreset } from '../src/shared/types/team-preset-types';

/** 将任意 MsgPack 载荷压缩并包装为 #TA# 长码，便于测试解码边界。 */
function packTa(val: MsgPackValue): string {
  return `#TA#${taMap.bytesToBase64(deflateZlib(encodeMsgPack(val)), false)}`;
}

describe('预设转阵容与 #TA# 编解码全分支覆盖', () => {
  it('convertPresetToLineupDocument 覆盖全部技能锁、缺失角色/契灵/御魂与默认文案回退', () => {
    const emptySnap = {} as unknown as AccountSnapshot;
    const preset: TeamPreset = {
      id: 'p1',
      name: '空预设',
      onmyojiUid: 'missing-o',
      hunlingUid: 'missing-h',
      onmyojiAiSkill: 1,
      heroUids: ['u1', 'u2', 'u3', 'u4', ''],
      heroAiSkills: [1, 3, 4, 9, 11],
      loadouts: { u1: { source: 'preset', uids: ['s-miss', 's1'] } },
    };
    const doc1 = convertPresetToLineupDocument(preset, emptySnap);
    expect(doc1.variants[0].onmyoji.aiSkill).toBe('s1');
    expect(doc1.variants[0].tag).toBe('账号预设');
    expect(doc1.author).toBe('账号队伍预设');

    const richSnap: AccountSnapshot = {
      name: '晴明大号',
      heroes: [
        {
          uid: 'o1',
          heroId: 0,
          selectedSkillIds: [1008, 1005],
          skills: [
            { id: 1008, level: 4 },
            { skill_id: 1005, level: 'bad' as unknown as number },
          ],
        },
        { uid: 'u1', heroId: 0, skills: [{ skill_id: 1, level: 'x' as unknown as number }] },
        { uid: 'u2', heroId: 591, star: 5, level: 35, awake: 0, skills: [] },
        { uid: 'u3', heroId: 579 },
        { uid: 'u4', heroId: 379, skills: [{ skill_id: 1, level: 5 }] },
      ],
      souls: [{ uid: 's1', name: '破势', suitId: 300010, position: 1, star: 6, strongLevel: 15 }],
      hunlings: [{ uid: 'h1', id: null as unknown as number, marks: [8, -1, 1.5] }],
    } as unknown as AccountSnapshot;
    const doc2 = convertPresetToLineupDocument(
      { ...preset, onmyojiUid: 'o1', hunlingUid: 'h1', onmyojiAiSkill: 4 },
      richSnap,
      '魂王组',
    );
    const v2 = doc2.variants[0];
    expect(v2.onmyoji.roleId).toBe(10);
    expect([v2.onmyoji.hunlingId, v2.onmyoji.aiSkill]).toEqual([null, 's4']);
    expect(v2.onmyoji.hunlingMarks).toEqual([8]);
    expect([
      v2.slots[0].heroId,
      v2.slots[1].aiSkill,
      v2.slots[2].aiSkill,
      v2.slots[3].aiSkill,
    ]).toEqual([null, 's3', 's4', 9]);
    expect(doc2.author).toContain('晴明大号');
    expect(v2.tag).toBe('预设 · 魂王组');
  });

  it('ta-soul-mapping 覆盖短长套装编号、非数组输入、畸形区间、全部套装模式与禁用编码', () => {
    expect(taSoul.asTaInt('bad', 7)).toBe(7);
    expect(taSoul.expandTaSuitId(1200)).toBe('1200');
    expect([taSoul.compactTaSuitId('bad'), taSoul.compactTaSuitId('1200')]).toEqual([0, 1200]);

    const brokenRaw = [
      1,
      99,
      0,
      [[99, 1, 2], [3, 'x', 'y'], [1]],
      ['bad', 0],
      new Map<MsgPackKey, MsgPackValue>([[6, 99]]),
      ['bad', [0, 0, 'x', 99], null],
    ];
    const d1 = taSoul.decodeTaSoulConfig(brokenRaw);
    expect([d1.metricId, d1.pattern, d1.highestStat]).toEqual([1, 'broken', null]);
    expect(d1.bounds[0]).toEqual({ stat: 'speed', min: null, max: null });
    expect(d1.main4).toEqual(['attackRate']);
    expect(taSoul.decodeTaSoulConfig([1, 2, 1, null, [null, [50]], null, null]).pattern).toBe(
      'boss2',
    );
    expect(taSoul.decodeTaSoulConfig([1, 2, 1, null, null, null, null]).pattern).toBe('none');
    expect(taSoul.decodeTaSoulConfig('not-array').enabled).toBe(true);
    expect(
      taSoul.encodeTaSoulConfig({ ...lcConst.createDefaultSoulRequirement(), enabled: false }),
    ).toBeNull();
    const encoded = taSoul.encodeTaSoulConfig({
      ...lcConst.createDefaultSoulRequirement(),
      enabled: true,
      pattern: '4+2',
      subSetId: 'bad',
      maxLevelOnly: false,
      sixStarOnly: false,
    }) as MsgPackValue[];
    expect([encoded[0], encoded[2], (encoded[4] as MsgPackValue[])[1]]).toEqual([0, 0, null]);
  });

  it('ta-long-mapping 与 ta-long-codec 覆盖畸形载荷、空档位、槽位补齐与额外顶层键', () => {
    expect(taMap.decodeTaOnmyojiSlot([10]).onmyoji.roleId).toBe(10);
    const oDec = taMap.decodeTaOnmyojiSlot([10, 2, 60, 0, [[1008, 5], ['bad'], [8]]]);
    expect(oDec.onmyoji.skillIds).toEqual([1008, 1008]);
    expect(
      taMap.decodeTaOnmyojiSlot([10, 2, 60, 0, 'not-arr']).onmyoji.skillIds.length,
    ).toBeGreaterThan(0);

    const oEnc = taMap.encodeTaOnmyojiSlot({
      ...lcConst.createDefaultOnmyojiSlot(),
      roleId: 10,
      skillIds: [1105],
      skillLevels: {},
    });
    expect((oEnc[4] as MsgPackValue[][])[0]).toEqual([1105, 5]);

    expect(taMap.decodeTaShikigamiSlot([1, 2], 1).slot.heroId).toBeNull();
    const sDec = taMap.decodeTaShikigamiSlot([0, 6, 40, 0, 'bad', null], 2);
    expect([sDec.slot.heroId, sDec.slot.awake]).toEqual([null, false]);
    const sEnc = taMap.encodeTaShikigamiSlot({
      ...lcConst.createEmptyShikigamiSlot(1),
      heroId: 591,
      awake: false,
      skills: [],
    }) as MsgPackValue[];
    expect([sEnc[3], sEnc[4]]).toEqual([0, [1, 1, 1]]);

    expect(() => decodeTaLongCode('no-code')).toThrow('未识别到有效');
    expect(() => decodeTaLongCode(packTa([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 'pad-non-map']))).toThrow(
      'MessagePack Map',
    );
    expect(() =>
      decodeTaLongCode(
        packTa(
          new Map<MsgPackKey, MsgPackValue>([
            [2, []],
            [99, 'pad-for-20-chars'],
          ]),
        ),
      ),
    ).toThrow('缺少出战槽位数组');

    const minDec = decodeTaLongCode(
      packTa(
        new Map<MsgPackKey, MsgPackValue>([
          [2, [[10, 2, 60, 0, []]]],
          [3, 123],
          [4, '   '],
          [77, 'custom'],
        ]),
      ),
    );
    expect([minDec.document.title, minDec.document.summary]).toEqual(['导入的官方长码阵容', '']);
    expect(minDec.preservedMeta.extraTopEntries).toEqual([[77, 'custom']]);

    const emptyDoc = lcConst.createEmptyLineupDocument('e1', '   ');
    expect(() => encodeTaLongCode({ ...emptyDoc, variants: [] })).toThrow('不包含任何可导出');
    const shortSlotsDoc = {
      ...emptyDoc,
      summary: undefined as unknown as string,
      variants: [
        {
          ...emptyDoc.variants[0],
          slots: emptyDoc.variants[0].slots.slice(0, 2),
          taPreservedMeta: {
            extraTopEntries: [
              [1, 999],
              [88, 'extra'],
            ] as const,
          },
        },
      ],
    };
    expect(encodeTaLongCode(shortSlotsDoc, 'missing-id').code.startsWith('#TA#')).toBe(true);
  });
});
