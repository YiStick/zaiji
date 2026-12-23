/** @file 验证博主头像组件的真实图片渲染、固有尺寸防抖动、React.memo 隔离、onError 降级与首字徽章规则。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CreatorAvatar,
  getCreatorMonogram,
} from '../../src/features/creator-recommendations/components/CreatorAvatar';
import { getCreatorMonogram as reexportedMonogram } from '../../src/features/creator-recommendations/components/CreatorCard';
import type { CreatorProfile } from '../../src/features/creator-recommendations/model/creator-types';
import { publishedImages } from '../../src/shared/images/published-images';

/** 构造测试用最小博主档案，按需覆盖头像和赛道字段。@param overrides 需覆盖的字段。@returns 完整档案对象。 */
function createProfile(overrides: Partial<CreatorProfile> = {}): CreatorProfile {
  return {
    id: 'test-creator',
    name: '姝酱的小本本',
    primaryCategory: 'pve',
    roleLabel: 'PVE 全能攻略',
    summary: '测试简介',
    tags: ['超鬼王'],
    activeEvidence: '2025 活跃',
    platforms: {},
    ...overrides,
  };
}

describe('CreatorAvatar 真实头像渲染与降级行为', () => {
  afterEach(() => vi.restoreAllMocks());

  it('配置 avatar 时通过 AssetImage 渲染真实图片与无障碍属性，并展示来源平台提示', () => {
    /** creator 含已核验头像逻辑路径与来源平台。 */
    const creator = createProfile({
      avatar: '/assets/creators/shujiang.png',
      avatarSource: 'bilibili',
    });
    const { container } = render(<CreatorAvatar creator={creator} />);
    const image = screen.getByAltText('姝酱的小本本 头像');
    expect(image.tagName).toBe('IMG');
    expect(image.getAttribute('src')).toBe('/assets/creators/shujiang.png');
    expect(image.getAttribute('width')).toBe('42');
    expect(image.getAttribute('height')).toBe('42');
    expect(image.getAttribute('loading')).toBe('lazy');
    expect(image.getAttribute('decoding')).toBe('async');
    expect(image.getAttribute('draggable')).toBe('false');
    const wrapper = container.querySelector('.cr-avatar');
    expect(wrapper?.classList.contains('cr-avatar--image')).toBe(true);
    expect(wrapper?.classList.contains('cr-avatar--pve')).toBe(true);
    expect(wrapper?.getAttribute('title')).toBe('姝酱的小本本（头像来源：B站）');
  });

  it('未配置 avatarSource 时不输出多余 title，图片加载失败后无痕降级为首字徽章，切换新路径可恢复', () => {
    /** first 与 second 分别用于验证 onError 降级以及切换头像路径后自动恢复图片展示。 */
    const first = createProfile({
      id: 'yys-fanghan',
      name: 'yys方寒',
      primaryCategory: 'pve',
      avatar: '/assets/creators/yys-fanghan.png',
    });
    const view = render(<CreatorAvatar creator={first} />);
    const firstWrapper = view.container.querySelector('.cr-avatar');
    expect(firstWrapper?.getAttribute('title')).toBeNull();
    const firstImage = screen.getByAltText('yys方寒 头像');
    fireEvent.error(firstImage);

    expect(screen.queryByAltText('yys方寒 头像')).toBeNull();
    const fallback = view.container.querySelector('.cr-avatar');
    expect(fallback?.classList.contains('cr-avatar--image')).toBe(false);
    expect(fallback?.getAttribute('aria-hidden')).toBe('true');
    expect(fallback?.textContent).toBe('方');

    const second = createProfile({
      id: 'xuqinglin',
      name: '徐清林',
      primaryCategory: 'pvp',
      avatar: '/assets/creators/xuqinglin.png',
      avatarSource: 'weibo',
    });
    view.rerender(<CreatorAvatar creator={second} />);
    const secondImage = screen.getByAltText('徐清林 头像');
    expect(secondImage.getAttribute('src')).toBe('/assets/creators/xuqinglin.png');
    expect(view.container.querySelector('.cr-avatar')?.getAttribute('title')).toBe(
      '徐清林（头像来源：微博）',
    );
  });

  it('无 avatar 或仅空白字符串时直接渲染赛道首字徽章，并保持 getCreatorMonogram 兼容导出', () => {
    /** noAvatar 与 blankAvatar 均应直接渲染单字徽章而不输出 img。 */
    const noAvatar = createProfile({ id: 'g1', name: '流沙河底', primaryCategory: 'guild' });
    const view = render(<CreatorAvatar creator={noAvatar} />);
    expect(screen.queryByRole('img')).toBeNull();
    const badge = view.container.querySelector('.cr-avatar');
    expect(badge?.classList.contains('cr-avatar--guild')).toBe(true);
    expect(badge?.textContent).toBe('流');

    const blankAvatar = createProfile({ id: 'g2', name: 'yys', avatar: '   ' });
    view.rerender(<CreatorAvatar creator={blankAvatar} />);
    expect(view.container.querySelector('.cr-avatar')?.textContent).toBe('Y');

    expect(reexportedMonogram).toBe(getCreatorMonogram);
    expect(getCreatorMonogram('yys·大名士')).toBe('大');
    expect(getCreatorMonogram('   ')).toBe('博');
  });

  it('相同 creator 引用下由 React.memo 隔离父级重渲染，避免无关头像重复渲染', () => {
    /** creator 保持稳定引用，通过 AssetImage 调用 publishedImages.peek 的次数验证是否跳过重渲染。 */
    const creator = createProfile({
      id: 'memo-creator',
      avatar: '/assets/creators/shujiang.png',
      avatarSource: 'bilibili',
    });
    const peekSpy = vi.spyOn(publishedImages, 'peek');
    const view = render(
      <div data-tick={1}>
        <CreatorAvatar creator={creator} />
      </div>,
    );
    expect(peekSpy).toHaveBeenCalled();
    peekSpy.mockClear();

    view.rerender(
      <div data-tick={2}>
        <CreatorAvatar creator={creator} />
      </div>,
    );
    expect(peekSpy).toHaveBeenCalledTimes(0);

    view.rerender(
      <div data-tick={3}>
        <CreatorAvatar creator={{ ...creator }} />
      </div>,
    );
    expect(peekSpy).toHaveBeenCalled();
  });
});
