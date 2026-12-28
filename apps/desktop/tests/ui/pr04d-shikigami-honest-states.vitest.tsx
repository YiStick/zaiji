/** @file PR-04D 回归测试：验证式神推荐页在式神域与收录域异常、残留数组及局部未读取下的诚实四态。 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { AccountSnapshot } from '../../src/shared/types/account-types';
import { ShikigamiRecommendationsPage } from '../../src/features/shikigami-recommendations/ShikigamiRecommendationsPage';
import { buildShikigamiRecommendations } from '../../src/features/shikigami-recommendations/model/recommendation-stats';

describe('PR-04D 式神推荐页与模型层诚实四态零折叠', () => {
  it('M-24: 式神域读取失败（含纯空白错误与残留非空 heroes 数组）严格阻断持有对比，零伪造缺失徽章', () => {
    const staleFailedSnap: AccountSnapshot = {
      name: '残留式神失败角色',
      captured_at: '2026-12-28T03:00:00Z',
      heroes: [{ heroId: 389, name: '天照', level: 40, star: 6, awake: 1 }],
      errors: { heroes: '   ' },
    };
    const items = buildShikigamiRecommendations(staleFailedSnap);
    expect(items.every((item) => item.ownership === null)).toBe(true);

    const { rerender } = render(<ShikigamiRecommendationsPage snapshot={staleFailedSnap} />);
    expect(screen.getByText('读取失败')).toBeTruthy();
    expect(screen.getByText(/未知读取异常/)).toBeTruthy();
    expect(screen.queryByText('当前缺失')).toBeNull();

    rerender(
      <ShikigamiRecommendationsPage
        snapshot={{
          name: '明确报错角色',
          captured_at: '2026-12-28T03:02:00Z',
          heroes: [],
          errors: { heroes: '式神内存解包受阻' },
        }}
      />,
    );
    expect(screen.getByText('读取失败')).toBeTruthy();
    expect(screen.getByText(/式神内存解包受阻/)).toBeTruthy();

    rerender(
      <ShikigamiRecommendationsPage
        snapshot={{ name: '仅读御魂角色', captured_at: '2026-12-28T03:05:00Z', souls: [] }}
      />,
    );
    expect(screen.getByText('未读取')).toBeTruthy();
    expect(screen.getByText(/当前角色快照尚未读取式神列表/)).toBeTruthy();

    rerender(
      <ShikigamiRecommendationsPage
        snapshot={{ name: '零式神新号', captured_at: '2026-12-28T03:10:00Z', heroes: [] }}
      />,
    );
    expect(screen.getByText(/^0 \/ \d+$/)).toBeTruthy();

    rerender(<ShikigamiRecommendationsPage snapshot={null} />);
    expect(screen.getByText(/当前未读取账号，正展示全量推荐优先级/)).toBeTruthy();
  });

  it('M-24: collected_hero_ids 域报错且残留旧数组时 everCollected 保持诚实未知态 null', () => {
    const snapWithCollectionErr: AccountSnapshot = {
      name: '图鉴收录域失败角色',
      captured_at: '2026-12-28T03:15:00Z',
      heroes: [],
      collected_hero_ids: [389],
      errors: { collected_hero_ids: '图鉴收录读取失败' },
    };
    const items = buildShikigamiRecommendations(snapWithCollectionErr);
    const amaterasu = items.find((item) => item.heroId === '389');
    expect(amaterasu?.ownership?.status).toBe('unowned');
    expect(amaterasu?.ownership?.everCollected).toBeNull();
  });
});
