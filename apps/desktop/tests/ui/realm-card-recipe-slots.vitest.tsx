/** @file 验证公共结界卡图标与三槽配方组件在紧凑/详情密度及缺图场景下的展示。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RealmCardIcon, RealmCardRecipeDisplay } from '@zaiji/game-assets';

describe('RealmCardIcon 与 RealmCardRecipeDisplay', () => {
  it('RealmCardIcon 支持静默省略和占位回退两种缺图策略', () => {
    /** rerender 用于在同容器内切换卡名与回退模式。 */
    const { container, rerender } = render(<RealmCardIcon name="伞结界" fallback="none" />);
    expect(container.firstChild).toBeNull();

    rerender(<RealmCardIcon name="伞结界" fallback="placeholder" size="sm" />);
    expect(screen.getByRole('img', { name: '伞结界图标暂缺' })).toBeTruthy();

    rerender(<RealmCardIcon name="太鼓" fallback="placeholder" size="md" />);
    const img = container.querySelector('img');
    expect(img?.getAttribute('src')).toBe('/assets/realm-cards/200031.png');
    fireEvent.error(img!);
    expect(screen.getByRole('img', { name: '太鼓图标暂缺' })).toBeTruthy();
  });

  it('RealmCardRecipeDisplay 在 compact 模式下展示星级、底卡标签、加号与最多三张图标', () => {
    const { container } = render(
      <RealmCardRecipeDisplay
        variant="compact"
        label="步骤配方"
        showDetailsToggle
        slots={[
          {
            star: 6,
            role: 'base',
            previewNames: ['伞室内', '斗鱼', '鬼火烧', '葫芦酒'],
            candidateNames: ['伞室内', '斗鱼', '鬼火烧', '葫芦酒'],
          },
          {
            star: 1,
            role: 'fodder',
            previewNames: ['太阴符咒'],
            candidateNames: ['太阴符咒'],
          },
          {
            star: 1,
            role: 'fodder',
            previewNames: ['太阴符咒'],
            candidateNames: ['太阴符咒'],
          },
        ]}
      />,
    );

    expect(screen.getByText('6 星')).toBeTruthy();
    expect(screen.getByText('底卡')).toBeTruthy();
    expect(screen.getByText('4 种可选')).toBeTruthy();
    expect(screen.getAllByText('+')).toHaveLength(2);
    /** 第一槽虽然传入 4 个名称，但最多只渲染 3 张图标；加上后两槽各 1 张共 5 张。 */
    expect(container.querySelectorAll('img')).toHaveLength(5);
    expect(screen.getByText('查看全部勾选卡种')).toBeTruthy();
  });
});
