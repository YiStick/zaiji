/** @file 验证全站 PageFrame 统一紧凑单行页头契约：常规页 compact + 问号气泡收纳说明、全出血页 studio-bar 与自定义说明透传。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PageFrame } from '../../src/shared/components/PageFrame';
import { pageDefinitions } from '../../src/shared/page-definitions';

describe('PageFrame 全站统一紧凑单行页头', () => {
  it('常规页面默认采用 compact 单行页头，自动将页面描述收进问号说明气泡而不占第二行', () => {
    const { container } = render(
      <PageFrame page={pageDefinitions['game-assets']} skeleton="catalog">
        <div>主体内容</div>
      </PageFrame>,
    );

    const header = container.querySelector<HTMLElement>('header.z-page-header');
    expect(header?.getAttribute('data-variant')).toBe('compact');
    expect(screen.getByRole('heading', { level: 1, name: '游戏资产' })).toBeTruthy();
    expect(screen.queryByText(pageDefinitions['game-assets'].description)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '查看游戏资产说明' }));
    expect(screen.getByText(pageDefinitions['game-assets'].description)).toBeTruthy();
  });

  it('全出血页面自动采用 studio-bar 紧凑顶条，并支持自定义多段帮助说明与无障碍标签', () => {
    const { container } = render(
      <PageFrame
        page={pageDefinitions['virtual-location']}
        skeleton="studio"
        fullBleed
        helpLabel="查看自定义定位说明"
        helpTitle="使用说明"
        helpLines={['第一行说明', '第二行说明']}
      >
        <div>地图画布</div>
      </PageFrame>,
    );

    const header = container.querySelector<HTMLElement>('header.z-page-header');
    expect(header?.getAttribute('data-variant')).toBe('studio-bar');
    expect(container.querySelector('.z-page-container')?.getAttribute('data-full-bleed')).toBe(
      'true',
    );
    expect(screen.queryByText('第一行说明')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '查看自定义定位说明' }));
    expect(screen.getByText('第一行说明')).toBeTruthy();
    expect(screen.getByText('第二行说明')).toBeTruthy();
  });
});
