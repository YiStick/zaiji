/** @file 验证近 180 天博主方案门禁、四大平台识别及 `eN...` 载荷原生解压规则目录提取。 */
import { describe, expect, it } from 'vitest';
import {
  daysBetweenIsoDates,
  publishCreatorCollections,
} from '../src/features/soul-discard/model/creator-publication';
import {
  creatorSchemes,
  filterCreatorSchemes,
  sortedCreatorNames,
} from '../src/features/soul-discard/model/creator-schemes';
import {
  CREATOR_CAPTURE_LABELS,
  CREATOR_PLATFORM_LABELS,
  creatorSources,
  detectCreatorPlatform,
} from '../src/features/soul-discard/model/creator-sources';
import {
  decodeSchemePayloadSummary,
  parseSchemeBinaryBuffer,
} from '../src/features/soul-discard/model/scheme-payload-summary';

describe('博主方案 180 天滑动门禁与四大平台识别', () => {
  it('默认目录仅保留近 180 天有效方案（抖音吊哥+方寒+夜笙共 10 份），彻底排除超期旧码', () => {
    expect(creatorSchemes).toHaveLength(10);
    expect(sortedCreatorNames(creatorSchemes)).toEqual(['抖音吊哥', 'yys方寒', '夜笙从小就很困']);
    expect(creatorSchemes.every((s) => daysBetweenIsoDates(s.published, '2026-11-27') <= 180)).toBe(
      true,
    );
    expect(CREATOR_PLATFORM_LABELS.douyin).toBe('抖音');
    expect(CREATOR_CAPTURE_LABELS['video-frame']).toBe('视频帧提取');
  });

  it('超过 180 天或未来日期整组拦截，支持按四大平台筛选与原文链接解析', () => {
    const sampleDiscard = { ...creatorSchemes.find((s) => s.kind === 'discard')! };
    const sampleEnhance = { ...creatorSchemes.find((s) => s.kind === 'enhance')! };

    const expired = publishCreatorCollections(
      [
        {
          author: sampleDiscard.author,
          tiers: [sampleDiscard.tier],
          entries: [
            { ...sampleDiscard, published: '2026-05-20', checked: '2026-11-08' },
            { ...sampleEnhance, published: '2026-10-01', checked: '2026-11-08' },
          ],
        },
      ],
      { nowDate: '2026-11-27', maxAgeDays: 180 },
    );
    expect(expired).toEqual([]);

    const bilibiliOnly = filterCreatorSchemes(creatorSchemes, '', '', '', 'bilibili');
    expect(bilibiliOnly.length).toBeGreaterThan(0);
    expect(bilibiliOnly.every((s) => detectCreatorPlatform(s) === 'bilibili')).toBe(true);
    expect(creatorSources(bilibiliOnly[0]!)?.[0]?.platform).toBe('bilibili');

    const douyinMock = {
      ...sampleDiscard,
      source: 'https://www.douyin.com/video/123456',
      platform: 'douyin' as const,
    };
    const xhsMock = {
      ...sampleDiscard,
      platform: undefined,
      source: 'https://www.xiaohongshu.com/explore/abcdef',
    };
    const weiboMock = {
      ...sampleDiscard,
      platform: undefined,
      source: 'https://www.sina.cn/news/detail/5337009264267889.html',
    };
    expect(detectCreatorPlatform(douyinMock)).toBe('douyin');
    expect(creatorSources(douyinMock)[0]?.label).toBe('抖音原文');
    expect(detectCreatorPlatform(xhsMock)).toBe('xiaohongshu');
    expect(creatorSources(xhsMock)[0]?.label).toBe('小红书原文');
    expect(detectCreatorPlatform(weiboMock)).toBe('weibo');
    expect(creatorSources(weiboMock)[0]?.url).toBe('https://weibo.com/detail/5337009264267889');
  });
});

describe('eN... 游戏二维码载荷原生解压与中文规则目录提取', () => {
  it('成功解压全部 8 份真实博主二维码载荷，提取准确方案类型与中文规则清单', async () => {
    for (const scheme of creatorSchemes) {
      const summary = await decodeSchemePayloadSummary(scheme.payload);
      expect(summary.kind).toBe(scheme.kind);
      expect(summary.ruleCount).toBeGreaterThan(0);
      expect(summary.ruleNames).toHaveLength(summary.ruleCount);
    }
    const nightDiscard = creatorSchemes.find((s) => s.id === 'night-discard')!;
    const cached = await decodeSchemePayloadSummary(nightDiscard.payload);
    expect(cached.ruleNames).toContain('无差别弃置1-6星');
    const diaogeEnhance = creatorSchemes.find((s) => s.id === 'diaoge-enhance')!;
    const diaogeSummary = await decodeSchemePayloadSummary(diaogeEnhance.payload);
    expect(diaogeSummary.ruleCount).toBe(60);
    expect(diaogeSummary.ruleNames).toContain('抖音吊哥18速胚子');
  });

  it('拒绝非法格式、错误魔数与截断缓冲区', async () => {
    await expect(decodeSchemePayloadSummary('invalid-payload')).rejects.toThrow('载荷格式无效');
    expect(() => parseSchemeBinaryBuffer(new Uint8Array([0x00, 0x01]))).toThrow('魔数无效');
    const badKind = new Uint8Array(17);
    badKind[0] = 0x45;
    badKind[1] = 0x53;
    badKind[16] = 0x09;
    expect(() => parseSchemeBinaryBuffer(badKind)).toThrow('未知方案类型');
    const truncated = new Uint8Array(18);
    truncated[0] = 0x45;
    truncated[1] = 0x53;
    truncated[16] = 0x00;
    truncated[17] = 50;
    expect(() => parseSchemeBinaryBuffer(truncated)).toThrow('越界');
  });
});
