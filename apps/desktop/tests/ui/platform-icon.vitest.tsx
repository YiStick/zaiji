/** @file 验证公共彩色 PlatformIcon 四平台品牌着色、无障碍模式及名片外链条交互。 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CreatorPlatformActions } from '../../src/features/creator-recommendations/components/CreatorPlatformActions';
import type { CreatorProfile } from '../../src/features/creator-recommendations/model/creator-types';
import { CREATOR_PLATFORMS, PlatformIcon, type CreatorPlatformId } from '@zaiji/ui';

/** 校验各平台核心品牌色，确保不依赖父级 currentColor。 */
const EXPECTED_BRAND_COLORS: Readonly<Record<CreatorPlatformId, readonly string[]>> = {
  bilibili: ['#FB7299', '#FFFFFF'],
  douyin: ['#161823', '#25F4EE', '#FE2C55', '#FFFFFF'],
  xiaohongshu: ['#FF2442', '#FFFFFF'],
  weibo: ['#E6162D', '#FF8200', '#1F2329'],
};

/** 构造含直链、仅昵称与未入驻三种状态的最小博主测试桩。 */
const SAMPLE_CREATOR: CreatorProfile = {
  id: 'sample-creator',
  name: '测试博主',
  primaryCategory: 'pve',
  roleLabel: 'PVE 攻略',
  summary: '测试简介',
  tags: ['魂王'],
  activeEvidence: '测试活跃记录',
  platforms: {
    bilibili: { status: 'verified', handle: '测试B站', url: 'https://space.bilibili.com/12345' },
    xiaohongshu: { status: 'nickname', handle: '测试红书', searchQuery: '测试红书 阴阳师' },
  },
};

describe('PlatformIcon 与名片平台外链条', () => {
  it('四平台均独立使用品牌彩色 SVG，不依赖 currentColor 且支持可读无障碍标签', () => {
    for (const { id: platform, name } of CREATOR_PLATFORMS) {
      const { container, unmount } = render(
        <PlatformIcon platform={platform} size={22} className="custom-icon" label={name} />,
      );
      const svg = screen.getByRole('img', { name });
      expect(svg.getAttribute('data-platform')).toBe(platform);
      expect(svg.getAttribute('width')).toBe('22');
      expect(svg.getAttribute('class')).toContain('z-platform-icon custom-icon');
      const markup = container.innerHTML;
      expect(markup).not.toContain('currentColor');
      for (const color of EXPECTED_BRAND_COLORS[platform]) {
        expect(markup).toContain(color);
      }
      unmount();
    }

    render(<PlatformIcon platform="weibo" label="新浪微博官方图标" />);
    expect(screen.getByRole('img', { name: '新浪微博官方图标' })).toBeTruthy();
  });

  it('名片平台外链条仅渲染已入驻平台，直链跳主页、仅昵称跳站内搜索页', () => {
    render(<CreatorPlatformActions creator={SAMPLE_CREATOR} />);
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(2);

    const bili = screen.getByRole('link', { name: 'B站 · 测试B站（打开主页）' });
    expect(bili.getAttribute('href')).toBe('https://space.bilibili.com/12345');
    expect(bili.getAttribute('target')).toBe('_blank');
    expect(bili.getAttribute('rel')).toBe('noreferrer');
    expect(bili.className).toContain('cr-plat-icon-link--verified');

    const xhs = screen.getByRole('link', { name: '小红书 · 测试红书（站内搜索）' });
    expect(xhs.getAttribute('href')).toBe(
      `https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent('测试红书 阴阳师')}`,
    );
    expect(xhs.getAttribute('target')).toBe('_blank');
    expect(xhs.className).toContain('cr-plat-icon-link--search');
    expect(screen.queryByRole('link', { name: /抖音|微博/ })).toBeNull();
  });
});
