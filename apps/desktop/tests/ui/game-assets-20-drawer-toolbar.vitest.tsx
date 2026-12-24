/** @file 验证游戏资产域 2.0：吸顶 FilterToolbar、ScrollTableBox、ResponsiveGrid 与三档详情抽屉。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GameAssetsPage } from '../../src/features/account-read/GameAssetsPage';
import { useAccountRead } from '../../src/features/account-read/hooks/useAccountRead';
import type { AccountSnapshot } from '../../src/shared/types/account-types';
import { soulCardSnapshot } from '../soul-card-fixture';

vi.mock('../../src/features/account-read/hooks/useBatchAccounts', () => ({
  useBatchAccounts: () => ({ selectLatest: vi.fn(), viewHistory: vi.fn(), read: vi.fn() }),
}));

const snapshot: AccountSnapshot = {
  ...soulCardSnapshot(),
  heroes: [
    {
      heroUid: 'hero-shiranui',
      heroId: 330,
      name: '不知火',
      rarity: 'SSR',
      level: 40,
      star: 6,
      awake: 1,
      skills: [
        { skill_id: 1, level: 5 },
        { skill_id: 2, level: 5 },
        { skill_id: 3, level: 5 },
      ],
    },
  ],
};

function GameAssetsHarness() {
  const account = useAccountRead();
  return <GameAssetsPage account={{ ...account, data: snapshot }} goToReading={vi.fn()} />;
}

describe('W2.4 游戏资产域 2.0 吸顶筛选栏与三档宽度详情抽屉', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('支持 FilterToolbar 一键清空筛选、ScrollTableBox 横滚表，点击式神不弹出抽屉且保留御魂三档详情抽屉', async () => {
    const { container } = render(<GameAssetsHarness />);

    // 1. 切换至「式神」分类：验证新版式神总览、无宽表切换、点击式神卡不弹出右侧详情抽屉
    fireEvent.click(screen.getByRole('tab', { name: /^式神\d/ }));
    expect(screen.getByRole('region', { name: '筛选与排序工具栏' })).toBeTruthy();
    expect(screen.getByRole('region', { name: '式神总览' })).toBeTruthy();
    expect(screen.queryByRole('radio', { name: '宽表' })).toBeNull();

    fireEvent.change(screen.getByLabelText('筛选数据'), { target: { value: '不知火' } });
    expect(screen.getByRole('button', { name: '清空筛选' })).toBeTruthy();

    fireEvent.click(screen.getByText('不知火'));
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '清空筛选' }));
    expect((screen.getByLabelText('筛选数据') as HTMLInputElement).value).toBe('');

    // 2. 切换至「御魂」分类：验证 ResponsiveGrid 与点击御魂卡打开三档宽度副属性详情抽屉
    fireEvent.click(screen.getByRole('tab', { name: /御魂/ }));
    expect(container.querySelector('.account-soul-grid.z-responsive-grid')).not.toBeNull();

    const firstSoulCard = screen.getAllByRole('article')[0]!;
    fireEvent.click(firstSoulCard);
    const soulDrawer = await screen.findByRole('dialog', { name: /狂骨/ });
    expect((soulDrawer as HTMLElement).style.width).toBe('440px');
    expect(within(soulDrawer).getByText('御魂主副属性与逐次强化详情')).toBeTruthy();

    fireEvent.click(within(soulDrawer).getByRole('radio', { name: '520px' }));
    expect((soulDrawer as HTMLElement).style.width).toBe('520px');

    fireEvent.click(within(soulDrawer).getByRole('radio', { name: '380px' }));
    expect((soulDrawer as HTMLElement).style.width).toBe('380px');

    fireEvent.click(within(soulDrawer).getByRole('button', { name: '关闭抽屉' }));
    expect(screen.queryByRole('dialog', { name: /狂骨/ })).toBeNull();
  });
});
