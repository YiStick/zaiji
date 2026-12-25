/** @file 回归护栏：验证独立主滚动容器（方案 A）、顶栏层级令牌、筛选条默认不吸顶及跨页 Z-Index 契约。 */
import { readFileSync } from 'node:fs';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HeroOverviewPanel } from '../../src/features/account-read/components/HeroOverviewPanel';
import { PetFilterBar } from '../../src/features/desktop-pet/components/PetFilterBar';
import type { AccountSnapshot } from '../../src/shared/types/account-types';

/** 读取相对 apps/desktop 的 UTF-8 样式源码。 */
function readCss(relPath: string): string {
  return readFileSync(relPath, 'utf8');
}

describe('主壳独立滚动容器与全站堆叠层级回归护栏', () => {
  it('应用外壳锁定根滚动并由 #z-shell-main 独立滚动，顶栏升级至 --z-idx-topbar', () => {
    const baseNav = readCss('src/shared/styles/base-navigation.css');
    const headers = readCss('src/shared/styles/layout-headers.css');
    const shell20 = readCss('src/shared/styles/zaiji-shell-20.css');
    const dataTable = readCss('src/shared/styles/data-table.css');
    const scrollbars = readCss('src/shared/styles/scrollbars.css');

    expect(baseNav).toMatch(/html:has\(\.app-shell\)[\s\S]*overflow:\s*hidden/);
    expect(baseNav).toMatch(/\.app-shell\s*\{[\s\S]*height:\s*100vh[\s\S]*overflow:\s*hidden/);
    expect(headers).toMatch(
      /\.main-area\s*>\s*main\s*\{[\s\S]*min-height:\s*0[\s\S]*overflow-y:\s*auto[\s\S]*scrollbar-gutter:\s*stable/,
    );
    expect(headers).toMatch(/\.topbar\s*\{[\s\S]*z-index:\s*var\(--z-idx-topbar\)/);
    expect(headers).not.toMatch(/\.topbar\s*\{[\s\S]*z-index:\s*var\(--z-idx-sticky\)/);
    expect(shell20).toMatch(/\.app-topbar\s*\{[\s\S]*z-index:\s*var\(--z-idx-topbar\)/);
    expect(dataTable).toMatch(/\.data-panel\s*\{[\s\S]*overflow:\s*clip/);
    expect(scrollbars).toContain('#z-shell-main::-webkit-scrollbar-track');
  });

  it('页内粘性与锚点偏移不再重复叠加 --topbar-height，防止在独立滚动视口顶部留出双倍空隙', () => {
    const scrollOffsetFiles = [
      'src/features/fengmo/question-results.css',
      'src/features/lineup-configurations/styles/lc-library.css',
      'src/features/lineup-configurations/styles/lc-inspector.css',
      'src/features/multi-launch/styles/multi-workspace/multi-toolbar.css',
      'src/features/realm-card-synthesis/styles/game-synthesis-review.css',
      'src/features/workbench/styles/version-calendar.css',
    ];
    for (const file of scrollOffsetFiles) {
      const css = readCss(file);
      expect(css, `${file} 不应再将 --topbar-height 混入 top 或 scroll-margin`).not.toMatch(
        /(?:^|\s)(?:top|scroll-margin(?:-top|-block-start)?)\s*:[^;]*--topbar-height/,
      );
    }
  });

  it('跨页业务浮层与提示遵循阶梯令牌，严禁以 --z-idx-sticky / --z-idx-dialog 越界压盖顶栏', () => {
    const recCss = readCss('src/features/lineup-recommendations/styles/recommendations.css');
    const recNotesCss = readCss(
      'src/features/lineup-recommendations/styles/recommendation-notes.css',
    );
    const locCss = readCss('src/features/virtual-location/virtual-location.css');
    const multiTipCss = readCss(
      'src/features/multi-launch/styles/multi-window-cards/window-card-controls.css',
    );
    const lcDrawerCss = readCss('src/features/lineup-configurations/styles/lc-immersive.css');
    const lcToastCss = readCss('src/features/lineup-configurations/styles/lc-controls.css');
    const crToastCss = readCss(
      'src/features/creator-recommendations/styles/creator-recommendations.css',
    );
    const switcherCss = readCss('src/shared/styles/account-switcher.css');

    expect(recCss).not.toContain('--z-idx-sticky');
    expect(recNotesCss).not.toContain('--z-idx-sticky');
    expect(locCss).not.toContain('--z-idx-dialog');
    expect(locCss).toMatch(/\.location-stage\s*\{[\s\S]*isolation:\s*isolate/);
    expect(multiTipCss).not.toContain('--z-idx-sticky');
    expect(lcDrawerCss).not.toContain('--z-idx-sticky');
    expect(lcDrawerCss).toContain('--z-idx-drawer');
    expect(lcToastCss).toContain('--z-idx-toast');
    expect(crToastCss).toContain('--z-idx-toast');
    expect(switcherCss).toContain('--z-idx-popover');
  });

  it('游戏资产式神总览与桌崽筛选工具条默认随内容自然滚走（data-sticky="false"）', () => {
    const snapshot = {
      name: '晴明',
      level: 60,
      heroes: [],
      collected_hero_ids: [],
    } as unknown as AccountSnapshot;

    const { unmount } = render(
      <HeroOverviewPanel
        data={snapshot}
        heroRows={[]}
        query=""
        onQueryChange={vi.fn()}
        category="全部"
        onCategoryChange={vi.fn()}
      />,
    );
    expect(
      screen.getByRole('region', { name: '筛选与排序工具栏' }).getAttribute('data-sticky'),
    ).toBe('false');
    unmount();

    render(
      <PetFilterBar
        rarity="all"
        status="all"
        query=""
        installedCount={0}
        matchedCount={0}
        onRarityChange={vi.fn()}
        onStatusChange={vi.fn()}
        onQueryChange={vi.fn()}
      />,
    );
    expect(
      screen.getByRole('region', { name: '筛选与排序工具栏' }).getAttribute('data-sticky'),
    ).toBe('false');
  });
});
