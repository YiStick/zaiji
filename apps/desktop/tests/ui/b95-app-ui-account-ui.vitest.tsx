/** @file 覆盖账号读取的荣誉面板、成就/徽章卡片、历史删除与档案对比弹框边界分支。 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AchievementCard } from '../../src/features/account-read/components/AchievementCard';
import { ArchiveHistory } from '../../src/features/account-read/components/ArchiveHistory';
import { BadgeCard } from '../../src/features/account-read/components/BadgeCard';
import { HonorsPanel } from '../../src/features/account-read/components/HonorsPanel';
import { ProfileArchiveDialog } from '../../src/features/account-read/components/ProfileArchiveDialog';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('账号荣誉与历史档案管理组件边界分支', () => {
  it('HonorsPanel、AchievementCard 与 BadgeCard 覆盖切换分类、搜索奖励、缺图标与应援徽章', () => {
    const onPageSize = vi.fn();
    render(
      <HonorsPanel
        pageSize={12}
        onPageSizeChange={onPageSize}
        data={{
          name: '晴明',
          achievements: [
            {
              id: 235,
              name: '',
              description: '测试描述',
              finished: false,
              claimed: false,
              current: 3,
              total: 10,
              rewards: [{ id: 1, name: '', amount: 5 }],
            },
            {
              id: 236,
              name: '已完成成就',
              description: '完成说明',
              finished: true,
              claimed: true,
              current: 10,
              total: 10,
              rewards: [{ id: 2, name: '勾玉', amount: 100 }],
            },
          ],
          badges: [
            { id: 950060, name: '流光徽章' },
            { id: 9999999, name: '' },
          ],
        }}
      />,
    );
    const searchInput = screen.getByPlaceholderText(/搜索/);
    fireEvent.change(searchInput, { target: { value: '勾玉' } });
    fireEvent.change(searchInput, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /徽章/ }));
    fireEvent.click(screen.getByRole('button', { name: /成就/ }));
    const sizeSelect = screen.queryByRole('combobox', { name: /每页/ });
    if (sizeSelect) fireEvent.change(sizeSelect, { target: { value: '24' } });

    const { container } = render(
      <>
        <AchievementCard
          item={{
            id: 9001,
            name: '',
            description: '进度成就',
            finished: false,
            claimed: false,
            current: 2,
            total: 5,
            rewards: [{ id: 10, name: '', amount: 1 }],
          }}
        />
        <BadgeCard badge={{ id: 950060, name: '应援·无挂件', held: true, supportId: 9999999 }} />
        <BadgeCard badge={{ id: 9999998, name: '', held: false }} />
      </>,
    );
    const img = container.querySelector('img');
    if (img) fireEvent.error(img);
    expect(screen.getByText('成就 9001')).toBeTruthy();
    expect(screen.getByText('应援式神未读取')).toBeTruthy();
  });

  it('ArchiveHistory 与 ProfileArchiveDialog 覆盖空历史、全选/单选勾选删除及对比入口', async () => {
    const remove = vi.fn(async () => true);
    const onClose = vi.fn();
    const { rerender, unmount } = render(
      <ArchiveHistory
        name="晴明"
        records={[]}
        remove={remove}
        close={onClose}
        view={vi.fn()}
        busy={false}
      />,
    );
    expect(screen.getByText('暂无已保存的历史记录。')).toBeTruthy();

    const records = [
      { id: 'r2', accountKey: '1:1', savedAt: '2026-12-02T00:00:00Z', snapshot: { name: '晴明' } },
      { id: 'r1', accountKey: '1:1', savedAt: '2026-12-01T00:00:00Z', snapshot: { name: '晴明' } },
    ];
    rerender(
      <ArchiveHistory
        name="晴明"
        records={records}
        remove={remove}
        close={onClose}
        view={vi.fn()}
        busy={false}
      />,
    );
    const checkboxes = screen.getAllByRole('checkbox');
    fireEvent.click(checkboxes[1]);
    fireEvent.click(checkboxes[1]);
    const selectAllBtn = screen.getByRole('button', { name: '全选历史' });
    fireEvent.click(selectAllBtn);
    fireEvent.click(selectAllBtn);
    const rowDeleteBtn = screen
      .getAllByRole('button', { name: '删除' })
      .find((btn) => !btn.hasAttribute('disabled'))!;
    fireEvent.click(rowDeleteBtn);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
    });
    expect(remove).toHaveBeenCalledWith(['r1']);
    unmount();

    const onAction = vi.fn();
    const { rerender: rerenderDialog } = render(
      <ProfileArchiveDialog
        roleName="晴明"
        records={records}
        identified
        action="more"
        busy={false}
        onClose={vi.fn()}
        onAction={onAction}
        onView={vi.fn()}
        onDelete={vi.fn(async () => true)}
        removeHistory={remove}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '对比历史快照' }));
    expect(onAction).toHaveBeenCalledWith('compare');
    rerenderDialog(
      <ProfileArchiveDialog
        roleName="晴明"
        records={records}
        identified
        action="compare"
        busy={false}
        onClose={vi.fn()}
        onAction={onAction}
        onView={vi.fn()}
        onDelete={vi.fn(async () => true)}
        removeHistory={remove}
      />,
    );
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});
