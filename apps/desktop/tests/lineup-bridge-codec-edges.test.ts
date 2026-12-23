/** @file 验证 MsgPack 编码、#TA# 御魂双向映射、计算器交接、zlib 解压与展示格式化边界。 */
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildSoulCalculatorHandoff } from '../src/features/lineup-configurations/model/lineup-bridge-calculator';
import {
  createDefaultOnmyojiSlot,
  createDefaultSoulRequirement,
  createEmptyShikigamiSlot,
} from '../src/features/lineup-configurations/model/lineup-constants';
import { decodeMsgPack } from '../src/features/lineup-configurations/model/ta-msgpack';
import {
  encodeMsgPack,
  MsgPackExt,
} from '../src/features/lineup-configurations/model/ta-msgpack-encode';
import {
  compactTaSuitId,
  decodeTaSoulConfig,
  encodeTaSoulConfig,
  expandTaSuitId,
} from '../src/features/lineup-configurations/model/ta-soul-mapping';
import { inflateRaw, inflateZlib } from '../src/features/lineup-configurations/model/zlib-inflate';
import {
  formatAiSkillLabel,
  formatMain246,
  formatMetricName,
  formatSoulComboLabel,
  getSlotStatBound,
  matchesRarityTab,
  resolveHeroDisplay,
  resolveHunlingDisplay,
  resolveRoleDisplay,
  resolveSoulDisplay,
  upsertStatBound,
} from '../src/features/lineup-configurations/utils/lineup-display';

describe('MsgPack、#TA# 映射、计算器交接、zlib 解压与展示格式化边界', () => {
  it('覆盖 MsgPack 各整数/浮点/长串/二进制/Ext/大数组与 Map 编解码往返', () => {
    const bigArr = Array.from({ length: 20 }, (_, i) => i);
    const bigMap = new Map<number | string, number>();
    for (let i = 0; i < 18; i++) bigMap.set(i, i * 2);
    const values = [
      null,
      true,
      false,
      0,
      -5,
      -100,
      -1000,
      -70000,
      200,
      1000,
      70000,
      3.5,
      'a'.repeat(40),
      'b'.repeat(260),
      new Uint8Array(10),
      new Uint8Array(260),
      new MsgPackExt(1, new Uint8Array(1)),
      new MsgPackExt(2, new Uint8Array(2)),
      new MsgPackExt(4, new Uint8Array(4)),
      new MsgPackExt(8, new Uint8Array(8)),
      new MsgPackExt(16, new Uint8Array(16)),
      new MsgPackExt(42, new Uint8Array(12)),
      new MsgPackExt(43, new Uint8Array(260)),
      bigArr,
      bigMap,
    ];
    for (const val of values) {
      const encoded = encodeMsgPack(val);
      expect(encoded.length).toBeGreaterThan(0);
      if (!(val instanceof MsgPackExt)) {
        const decoded = decodeMsgPack(encoded);
        if (val instanceof Uint8Array) expect((decoded as Uint8Array).length).toBe(val.length);
        else if (val instanceof Map) expect((decoded as Map<unknown, unknown>).size).toBe(val.size);
        else expect(decoded).toEqual(val);
      }
    }
  });

  it('覆盖 #TA# 双向映射、计算器交接、zlib 错误头与展示格式化全分支', () => {
    expect(expandTaSuitId(10)).toBe('300010');
    expect(compactTaSuitId('bad')).toBe(0);
    expect(decodeTaSoulConfig(null).enabled).toBe(false);
    expect(decodeTaSoulConfig('bad').enabled).toBe(true);

    const soul = {
      ...createDefaultSoulRequirement(),
      enabled: true,
      pattern: '4+effect' as const,
      mainSetId: '300002',
      twoPieceEffect: 1 as const,
      bounds: [{ stat: 'crit' as const, min: 100, max: 105 }],
      extra: { attackRate: 10, attackFlat: 50, crit: 5, critDamage: 20 },
      targetScore: 22000,
      highestStat: 'attack' as const,
      main2: ['attackRate' as const],
      main4: ['attackRate' as const],
      main6: ['critDamage' as const],
    };
    const decoded = decodeTaSoulConfig(encodeTaSoulConfig(soul));
    expect(decoded.pattern).toBe('4+effect');
    expect(decoded.targetScore).toBe(22000);
    expect(decoded.highestStat).toBe('attack');

    const s1 = { ...createEmptyShikigamiSlot(1), heroId: 330, soul };
    const s2 = {
      ...createEmptyShikigamiSlot(2),
      heroId: 219,
      soul: {
        ...createDefaultSoulRequirement(),
        enabled: true,
        pattern: '2+2+2' as const,
        mainSetId: '300002',
        subSetId: '300003',
        thirdSetId: '300004',
      },
    };
    const s3 = {
      ...createEmptyShikigamiSlot(3),
      heroId: 288,
      soul: {
        ...createDefaultSoulRequirement(),
        enabled: true,
        pattern: 'boss2' as const,
        subSetId: '300050',
      },
    };
    const handoff = buildSoulCalculatorHandoff({
      id: 'd1',
      title: '测试',
      category: 'custom',
      difficulty: 1,
      author: '',
      summary: '',
      starred: false,
      createdAt: '',
      updatedAt: '',
      activeVariantId: 'v1',
      variants: [
        {
          id: 'v1',
          name: 'v1',
          tag: '',
          officialLongCode: '',
          officialShortCode: '',
          preferredCopyTrack: 'long',
          onmyoji: createDefaultOnmyojiSlot(),
          slots: [s1, s2, s3, createEmptyShikigamiSlot(4), createEmptyShikigamiSlot(5)],
          relations: [
            {
              id: 'r1',
              leftSlotId: s1.id,
              rightSlotId: s2.id,
              stat: 'speed',
              operator: 'gt',
              scale: 1,
              offset: 0,
            },
          ],
          flowSteps: [],
          taPreservedMeta: null,
        },
      ],
    });
    expect(handoff.members).toHaveLength(3);
    expect(handoff.relations).toHaveLength(1);

    /** zlib 正常解压（无压缩块与标准 zlib）及畸形头校验。 */
    const rawStored = new Uint8Array([0x01, 0x02, 0x00, 0xfd, 0xff, 0x41, 0x42]);
    expect(Array.from(inflateRaw(rawStored))).toEqual([0x41, 0x42]);
    const validZlib = deflateSync(Buffer.from('hello-zaiji-lineup'));
    expect(new TextDecoder().decode(inflateZlib(new Uint8Array(validZlib)))).toBe(
      'hello-zaiji-lineup',
    );
    expect(() => inflateZlib(new Uint8Array([1, 2]))).toThrow('长度不足');
    expect(() => inflateZlib(new Uint8Array([0x00, 0x00, 0, 0, 0, 0]))).toThrow('头部校验');
    expect(() => inflateZlib(new Uint8Array([0x78, 0xbb, 0, 0, 0, 0]))).toThrow('预设字典');
    expect(() => inflateRaw(new Uint8Array([0x07]))).toThrow('无效压缩块类型');

    expect(resolveHeroDisplay(null).name).toBe('待选式神');
    expect(resolveRoleDisplay(9999).groupLabel).toBe('阴阳师');
    expect(resolveSoulDisplay(null).name).toBe('散件/未选');
    expect(resolveHunlingDisplay(null).name).toBe('无契灵要求');
    expect(resolveHunlingDisplay(1, true).icon).toContain('shiny-transparent.png');
    expect(formatAiSkillLabel(8)).toBe('锁#8');
    expect(formatSoulComboLabel(soul)).toContain('+');
    expect(formatSoulComboLabel(s2.soul)).toContain('+');
    expect(formatSoulComboLabel(s3.soul)).toContain('散件');
    expect(formatMain246(soul)).toContain('/');
    expect(formatMetricName(999)).toBe('伤害输出');
    expect(getSlotStatBound(s1, 'crit')?.min).toBe(100);
    expect(upsertStatBound(soul.bounds, 'crit', null, null)).toHaveLength(0);
    expect(matchesRarityTab('330', 'G', '呱太')).toBe(true);
    expect(matchesRarityTab('330', 'SSR', '全部')).toBe(true);
  });
});
