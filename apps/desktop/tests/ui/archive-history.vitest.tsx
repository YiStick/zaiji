/** @file 验证历史弹框的最新记录保护和成长回顾计算。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ArchiveHistory } from '../../src/features/account-read/components/ArchiveHistory';
import { GrowthReview } from '../../src/features/account-read/components/GrowthReview';
import type { ArchiveRecord } from '../../src/features/account-read/model/archive-model';

/** records 是同一角色的两次不含真实账号信息的测试快照。 */
const records: ArchiveRecord[] = [
  {
    id: 'old',
    accountKey: 'a',
    savedAt: '2026-01-01T00:00:00Z',
    snapshot: { signTotal: 20, heroes: [], souls: [] },
  },
  {
    id: 'new',
    accountKey: 'a',
    savedAt: '2026-01-02T00:00:00Z',
    snapshot: { signTotal: 25, heroes: [], souls: [] },
  },
];

describe('角色历史弹框', () => {
  it('最新快照不可勾选删除，查看旧快照返回其原始数据', () => {
    /** view 用于核对传出的历史快照，remove 确认没有误删。 */
    const view = vi.fn(),
      remove = vi.fn(async () => true);
    render(
      <ArchiveHistory
        name="测试"
        records={records}
        view={view}
        remove={remove}
        busy={false}
        close={vi.fn()}
      />,
    );
    /** rows 按新到旧排列，第一行应受到保护。 */
    const rows = document.querySelectorAll('.history-record');
    expect(
      (within(rows[0] as HTMLElement).getByRole('checkbox') as HTMLInputElement).disabled,
    ).toBe(true);
    fireEvent.click(within(rows[1] as HTMLElement).getByRole('button', { name: '查看' }));
    expect(view).toHaveBeenCalledWith(records[0].snapshot);
    expect(remove).not.toHaveBeenCalled();
  });

  it('按时间顺序对比两份记录，并允许选择主题', () => {
    render(<GrowthReview name="测试" records={records} close={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /生成成长回顾/ }));
    expect(screen.getByText('+5')).toBeTruthy();
    fireEvent.click(
      within(document.querySelector('.growth-topics') as HTMLElement).getByRole('checkbox', {
        name: /御魂/,
      }),
    );
    expect(screen.queryByText('这段时间的变化')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /生成成长回顾/ }));
    expect(screen.queryByText('+15 御魂')).toBeNull();
  });
});
