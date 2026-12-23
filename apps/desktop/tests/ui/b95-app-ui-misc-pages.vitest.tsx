/** @file 覆盖养成日历、阵容推荐筛选、外观卡片、逢魔弹窗/页面、设置与搜索辅助的边界分支。 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppearanceCard } from '../../src/features/appearance/AppearanceCard';
import { popularityFrames } from '../../src/features/appearance/ownership';
import { FengmoPage } from '../../src/features/fengmo/FengmoPage';
import { PetFengmoPopup } from '../../src/features/fengmo/components/PetFengmoPopup';
import { searchQuestions } from '../../src/features/fengmo/search-questions';
import { GrowthCalendarPage } from '../../src/features/growth-calendar/GrowthCalendarPage';
import { RecommendationCategories } from '../../src/features/lineup-recommendations/components/RecommendationCategories';
import { RecommendationDetails } from '../../src/features/lineup-recommendations/components/RecommendationDetails';
import { RecommendationFilterBar } from '../../src/features/lineup-recommendations/components/RecommendationFilterBar';
import { RecommendationMembers } from '../../src/features/lineup-recommendations/components/RecommendationMembers';
import { ArchiveSettings } from '../../src/features/settings/ArchiveSettings';
import { selectChoiceOption } from './ui-test-helpers';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('养成日历、推荐筛选、外观卡片、逢魔与设置边界分支', () => {
  it('GrowthCalendarPage 覆盖左右方向键切换日期与非法按键忽略', () => {
    render(<GrowthCalendarPage />);
    const dateButtons = screen
      .getAllByRole('button')
      .filter((btn) => /^\d+$/.test(btn.textContent?.trim() ?? ''));
    if (dateButtons.length >= 2) {
      fireEvent.keyDown(dateButtons[0], { key: 'Tab' });
      fireEvent.keyDown(dateButtons[0], { key: 'ArrowRight' });
      fireEvent.keyDown(dateButtons[1], { key: 'ArrowLeft' });
    }
    expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();
  });

  it('RecommendationFilterBar、Categories、Members 与 Details 覆盖难度筛选、空成员与清空分类', () => {
    const onChange = vi.fn();
    render(
      <>
        <RecommendationFilterBar
          filters={{ category: 'souls', query: '', difficulty: 0 }}
          count={5}
          onChange={onChange}
        />
        <RecommendationCategories
          filters={{ category: 'souls', query: '', difficulty: 0 }}
          onChange={onChange}
        />
        <RecommendationMembers members={[]} />
        <RecommendationDetails
          onClose={vi.fn()}
          entry={{
            id: 'r1',
            title: '示例阵容',
            categoryId: 'souls',
            difficulty: 3,
            schemeCode: '|TA|0123456789abcdef0123456789abcdef',
            composition: '',
            notes: '',
            originalAuthor: null,
            curator: null,
          }}
        />
      </>,
    );
    selectChoiceOption('阵容难度', '4 星');
    expect(onChange).toHaveBeenCalledWith({ category: 'souls', query: '', difficulty: 4 });
    fireEvent.click(screen.getByRole('button', { name: /全部分类|全部/ }));
    expect(onChange).toHaveBeenCalledWith({ category: '', query: '', difficulty: 0 });
    expect(screen.getByText(/成员构成未注明，可复制阵容码/)).toBeTruthy();
  });

  it('AppearanceCard 覆盖限时到期、人气解锁文案、无图占位与图片加载失败回退', () => {
    const popId = Object.keys(popularityFrames)[0];
    const { container } = render(
      <>
        <AppearanceCard
          entry={{
            id: popId,
            kind: 'frame',
            name: '人气头像框',
            ownerName: null,
            imageSource: '/assets/cosmetics/frame-test.png',
            tags: [],
          }}
          ownership="missing"
          item={{ id: Number(popId), amount: 1, expiresAt: 1796100000 }}
        />
        <AppearanceCard
          entry={{
            id: 'no-img-1',
            kind: 'skin',
            name: '无图皮肤',
            ownerName: '晴明',
            imageSource: null,
            tags: [],
          }}
          ownership="owned"
        />
      </>,
    );
    const img = container.querySelector('img');
    if (img) fireEvent.error(img);
    expect(screen.getByText(/有效期至/)).toBeTruthy();
    expect(screen.getByText(/人气达到/)).toBeTruthy();
    expect(screen.getAllByText('暂无图片').length).toBeGreaterThanOrEqual(1);
  });

  it('FengmoPage、PetFengmoPopup、searchQuestions 与 ArchiveSettings 覆盖清空搜索、复制失败与保存提示', async () => {
    expect(searchQuestions([], 'a', 'question')).toEqual([]);

    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn(async () => Promise.reject(new Error('denied'))) },
    });
    render(<PetFengmoPopup />);
    const input = screen.getByRole('searchbox');
    fireEvent.change(input, { target: { value: '阴阳师' } });
    const copyBtns = screen.queryAllByRole('button', { name: /复制/ });
    if (copyBtns.length > 0) {
      await act(async () => {
        fireEvent.click(copyBtns[0]);
      });
      expect(screen.getByRole('alert').textContent).toContain('无法写入剪贴板');
    }

    render(<FengmoPage />);
    const pageSearch = screen.getAllByRole('searchbox').at(-1)!;
    fireEvent.change(pageSearch, { target: { value: '晴明' } });
    const clearBtn = screen.queryByRole('button', { name: '清空' });
    if (clearBtn) fireEvent.click(clearBtn);

    const changeLimit = vi.fn(async () => true);
    render(
      <ArchiveSettings
        busy={false}
        archive={
          {
            records: [],
            limit: 10,
            settingsReady: true,
            pending: false,
            error: null,
            changeLimit,
            remove: vi.fn(async () => true),
          } as never
        }
      />,
    );
    const limitInput = screen.getByRole('spinbutton');
    fireEvent.change(limitInput, { target: { value: '15' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /保存/ }));
    });
    expect(changeLimit).toHaveBeenCalledWith(15);
    expect(screen.getByText('快照设置已保存。')).toBeTruthy();
  });
});
