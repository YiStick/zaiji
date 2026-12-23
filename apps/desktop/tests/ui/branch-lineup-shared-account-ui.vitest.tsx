/** @file 覆盖 AccountOverview、DataTableCell、DataPanel 与 GrowthReview 全部条件渲染分支。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AccountOverview } from '../../src/features/account-read/components/AccountOverview';
import { DataPanel } from '../../src/features/account-read/components/DataPanel';
import type { DataPanelProps } from '../../src/features/account-read/components/data-panel-types';
import { DataTableCell } from '../../src/features/account-read/components/DataTableCell';
import { GrowthReview } from '../../src/features/account-read/components/GrowthReview';
import type { ArchiveRecord } from '../../src/features/account-read/model/archive-model';
import type { AccountSnapshot, DataRow } from '../../src/shared/types/account-types';

describe('账号读取与成长回顾组件全分支覆盖', () => {
  it('AccountOverview 覆盖完整信息与全部缺失字段回退态', () => {
    const { rerender } = render(
      <AccountOverview
        data={
          {
            name: '晴明',
            level: 60,
            server_id: 10001,
            short_id: 88888,
            signTotal: 999,
            captured_at: '2026-05-01T10:00:00Z',
          } as unknown as AccountSnapshot
        }
      />,
    );
    expect(screen.getByText('晴明')).toBeTruthy();
    expect(screen.getByText('999 天')).toBeTruthy();

    rerender(<AccountOverview data={{} as AccountSnapshot} />);
    expect(screen.getByText('未识别')).toBeTruthy();
    expect(screen.getByText('未读取')).toBeTruthy();
    expect(screen.getByText('未知')).toBeTruthy();
  });

  it('DataTableCell 覆盖资源未知名、御魂名/星级/主副属性、式神头像缺省名与结界卡', () => {
    const rows: Array<[string, string, DataRow]> = [
      ['realm_cards', 'name', { name: '' }],
      ['items', 'name', { name: '' }],
      ['souls', 'name', { name: undefined }],
      ['souls', 'name', { name: '破势' }],
      ['souls', 'star', { star: null }],
      ['souls', 'star', { star: 6 }],
      ['souls', 'baseAttrs', { baseAttrsRaw: { attack: 486 } }],
      ['souls', 'randomAttrs', { randomAttrsRaw: { speed: 17.5 } }],
      ['heroes', 'avatar', { avatar: '/assets/shikigami/591.png', canonicalName: undefined }],
      ['items', 'amount', { amount: 42 }],
    ];
    for (const [tab, field, row] of rows) {
      const { unmount } = render(<DataTableCell tab={tab} field={field} row={row} />);
      unmount();
    }
    render(<DataTableCell tab="items" field="name" row={{ name: '' }} />);
    expect(screen.getByText('名称未识别')).toBeTruthy();
  });

  it('DataPanel 覆盖 honors、appearance、inventory 错误、items、skin_fragments 与碎片/式神分类切换', () => {
    const selectTab = vi.fn();
    const setPage = vi.fn();
    const setFragmentCategory = vi.fn();
    const setCardPageSize = vi.fn();
    const baseData = {
      name: '晴明',
      items: [],
      errors: { items: '资源读取超时', heroes: '式神读取失败', fragments: '碎片异常' },
    } as unknown as AccountSnapshot;
    const baseLists: Record<string, DataRow[] | null> = {
      heroes: [{ heroId: 591, canonicalName: '雪御前', rarity: 'SSR', count: 1 }],
      fragments: [{ heroId: 591, name: '雪御前', rarity: 'SSR', amount: 10 }],
      skin_fragments: [{ name: '花合战皮肤', amount: 20 }],
      items: [{ name: '勾玉', amount: 100 }],
      souls: [],
      hunlings: [],
      roles: [],
      realm_cards: [],
    };
    const commonProps = {
      data: baseData,
      selectTab,
      lists: baseLists,
      search: '',
      setSearch: vi.fn(),
      setPage,
      fragmentCategory: '全部',
      setFragmentCategory,
      cardPageSize: 12 as const,
      setCardPageSize,
      sort: null,
      setSort: vi.fn(),
      current: 0,
      pages: 1,
      pageSize: 12,
    } as unknown as Omit<DataPanelProps, 'tab' | 'failureKey' | 'filtered'>;

    const { rerender } = render(
      <DataPanel {...commonProps} tab="honors" failureKey="honors" filtered={[]} />,
    );
    expect(screen.getByRole('tablist')).toBeTruthy();

    rerender(<DataPanel {...commonProps} tab="appearance" failureKey="appearance" filtered={[]} />);
    rerender(<DataPanel {...commonProps} tab="inventory" failureKey="items" filtered={[]} />);
    expect(screen.getByText(/读取失败：资源读取超时/)).toBeTruthy();

    rerender(
      <DataPanel
        {...commonProps}
        tab="items"
        failureKey="items"
        filtered={baseLists.items ?? []}
      />,
    );
    rerender(
      <DataPanel
        {...commonProps}
        tab="skin_fragments"
        failureKey="skin_fragments"
        filtered={baseLists.skin_fragments ?? []}
      />,
    );
    rerender(
      <DataPanel
        {...commonProps}
        tab="fragments"
        failureKey="fragments"
        filtered={baseLists.fragments ?? []}
      />,
    );
    const ssrBtn = screen.queryByRole('button', { name: /SSR/ });
    if (ssrBtn) fireEvent.click(ssrBtn);

    rerender(
      <DataPanel
        {...commonProps}
        tab="heroes"
        failureKey="heroes"
        filtered={baseLists.heroes ?? []}
      />,
    );
    const heroSsrBtn = screen.queryByRole('button', { name: /SSR/ });
    if (heroSsrBtn) fireEvent.click(heroSsrBtn);
    expect(setPage).toHaveBeenCalled();
  });

  it('GrowthReview 覆盖非法读取时间回退、单记录不可生成、勾选主题切换与对比表格渲染', () => {
    const r1: ArchiveRecord = {
      id: 'a1',
      accountKey: 'k1',
      savedAt: '2026-04-01T00:00:00Z',
      snapshot: {
        name: '晴明',
        captured_at: 'invalid-date',
        signTotal: 100,
        heroes: undefined,
        souls: undefined,
      } as unknown as AccountSnapshot,
    };
    const r2: ArchiveRecord = {
      id: 'a2',
      accountKey: 'k1',
      savedAt: '2026-05-01T00:00:00Z',
      snapshot: {
        name: '晴明',
        captured_at: '2026-05-01T08:00:00Z',
        signTotal: 130,
        heroes: [{ heroId: 591, star: 6 }],
        souls: [{ uid: 's1', strongLevel: 15 }],
      } as unknown as AccountSnapshot,
    };

    const first = render(<GrowthReview name="晴明" records={[r1]} close={vi.fn()} />);
    expect(screen.getByText('请选择两份不同记录')).toBeTruthy();
    first.unmount();

    render(<GrowthReview name="晴明" records={[r1, r2]} close={vi.fn()} />);
    const checkboxes = screen.getAllByRole('checkbox');
    /** 取消勾选再重新勾选第一条记录与第一个主题，覆盖正反两支状态迁移。 */
    fireEvent.click(checkboxes[0]);
    fireEvent.click(checkboxes[0]);
    const topicBox = screen.getByRole('checkbox', { name: /角色/ });
    fireEvent.click(topicBox);
    fireEvent.click(topicBox);
    fireEvent.click(screen.getByRole('button', { name: /生成成长回顾/ }));
    expect(screen.getByText('这段时间的变化')).toBeTruthy();
    expect(screen.getByText('+30')).toBeTruthy();
  });
});
