/** @file 验证角色档案横向轨道测量翻页、历史记录批量删除、资源概况及成就徽章筛选。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountProfileRail } from '../../src/features/account-read/components/AccountProfileRail';
import { ArchiveHistory } from '../../src/features/account-read/components/ArchiveHistory';
import { HonorsPanel } from '../../src/features/account-read/components/HonorsPanel';
import { ResourceSummary } from '../../src/features/account-read/components/ResourceSummary';
import type { ArchiveRecord } from '../../src/features/account-read/model/archive-model';
import { selectChoiceOption } from './ui-test-helpers';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AccountProfileRail、ArchiveHistory、ResourceSummary 与 HonorsPanel', () => {
  it('AccountProfileRail 在有像素宽度的轨道中测量可见范围并执行前后翻页与激活项定位', () => {
    /** 构造可控 DOMRect 与 scrollTo，验证完整可见卡测量与平滑/立即翻页逻辑。 */
    class InstantResizeObserver {
      observe(): void {}
      disconnect(): void {}
    }
    vi.stubGlobal('ResizeObserver', InstantResizeObserver);
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true })),
    );

    const scrollTo = vi.fn();
    let currentScroll = 0;
    const origRect = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.classList.contains('profile-rail')) {
        return { left: 0, right: 300, width: 300, top: 0, bottom: 100, height: 100 } as DOMRect;
      }
      const cardIndex = Number(this.getAttribute('data-card-index'));
      if (Number.isFinite(cardIndex) && this.hasAttribute('data-card-index')) {
        const left = cardIndex * 160 - currentScroll;
        return {
          left,
          right: left + 150,
          width: 150,
          top: 0,
          bottom: 100,
          height: 100,
        } as DOMRect;
      }
      return origRect.call(this);
    });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(640);
    Object.defineProperty(HTMLElement.prototype, 'scrollLeft', {
      configurable: true,
      get: () => currentScroll,
      set: (value: number) => {
        currentScroll = value;
      },
    });
    HTMLElement.prototype.scrollTo = scrollTo;

    const { rerender } = render(
      <AccountProfileRail count={4} activeIndex={0}>
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} data-card-index={idx}>
            角色 {idx + 1}
          </div>
        ))}
      </AccountProfileRail>,
    );

    expect(screen.getByText('4 个角色')).toBeTruthy();
    const nextBtn = screen.getByRole('button', { name: '下一张档案' });
    const prevBtn = screen.getByRole('button', { name: '上一张档案' });
    expect((prevBtn as HTMLButtonElement).disabled).toBe(true);
    expect((nextBtn as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(nextBtn);
    expect(scrollTo).toHaveBeenCalledWith({ left: 160, behavior: 'auto' });

    /** 滚动到中段触发 onScroll，使前后按钮同时可用并测试上一张。 */
    currentScroll = 160;
    fireEvent.scroll(screen.getByRole('group', { name: '角色档案横向列表' }));
    expect((prevBtn as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(prevBtn);
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 0, behavior: 'auto' });

    /** 切换 activeIndex 到视口外第 4 张时自动水平滚动对齐。 */
    rerender(
      <AccountProfileRail count={4} activeIndex={3}>
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} data-card-index={idx}>
            角色 {idx + 1}
          </div>
        ))}
      </AccountProfileRail>,
    );
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'auto' }));
    vi.restoreAllMocks();
  });

  it('ArchiveHistory 支持查看历史、全选/反选旧记录及确认删除', async () => {
    const records: ArchiveRecord[] = [
      {
        id: 'new-1',
        accountKey: '1:100',
        savedAt: '2026-11-26T10:00:00Z',
        snapshot: { name: '晴明', heroes: [], souls: [] },
      },
      {
        id: 'old-1',
        accountKey: '1:100',
        savedAt: '2026-11-25T10:00:00Z',
        snapshot: { name: '晴明' },
      },
    ];
    const remove = vi.fn(async () => true);
    const view = vi.fn();
    const close = vi.fn();

    render(
      <ArchiveHistory
        name="晴明"
        records={records}
        remove={remove}
        close={close}
        view={view}
        busy={false}
      />,
    );
    expect(screen.getByText('共 2 份历史记录')).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: '查看' })[0]);
    expect(view).toHaveBeenCalledWith(records[0].snapshot);

    /** 全选历史仅勾选可删旧记录（跳过最新一条），再点击批量删除并确认。 */
    fireEvent.click(screen.getByRole('button', { name: '全选历史' }));
    expect(screen.getByRole('button', { name: '删除 1 份' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '删除 1 份' }));
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith(['old-1']));
  });

  it('ResourceSummary 与 HonorsPanel 正确统计资源及切换成就/徽章筛选与错误态', () => {
    const { container, rerender } = render(<ResourceSummary items={null} />);
    expect(container.firstChild).toBeNull();

    rerender(
      <ResourceSummary
        items={[{ name: '勾玉', amount: 1200 }, { name: '金币', amount: 0 }, { amount: 5 }]}
      />,
    );
    expect(container.textContent).toContain('已读取 3 条');
    expect(container.textContent).toContain('数量大于零 2 条');
    expect(container.textContent).toContain('数量为零 1 条');
    expect(container.textContent).toContain('名称未识别 1 条');

    const onPageSizeChange = vi.fn();
    const validHonorData = {
      name: '晴明',
      achievements: [
        {
          id: 235,
          name: '非酋·初级',
          description: '连续 200 次未出 SSR',
          finished: true,
          claimed: true,
          current: 200,
          total: 200,
          rewards: [{ id: 1, name: '勾玉', amount: 1000 }],
        },
      ],
      badges: [{ id: 999999, name: '自定义徽章', description: '扩展', category: '纪念' }],
    };
    const honorView = render(
      <HonorsPanel
        pageSize={8}
        onPageSizeChange={onPageSizeChange}
        data={{ ...validHonorData, errors: { honors: '荣誉接口超时' } }}
      />,
    );
    expect(screen.getByText(/读取失败：荣誉接口超时/)).toBeTruthy();
    expect(screen.getByText('成就数据读取失败，请重新读取账号。')).toBeTruthy();

    honorView.rerender(
      <HonorsPanel pageSize={8} onPageSizeChange={onPageSizeChange} data={validHonorData} />,
    );
    selectChoiceOption('成就状态', '未完成');
    expect(screen.getByText('没有找到符合条件的数据')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /徽章/ }));
    selectChoiceOption('徽章状态', '已获得');
    expect(screen.getByText('自定义徽章')).toBeTruthy();
  });
});
