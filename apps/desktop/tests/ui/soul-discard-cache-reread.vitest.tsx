/** @file 验证 +15 满级整理结果缓存（切页返回恢复、变更温和提示不白屏）与原地单角色重读回调。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccountReadState } from '../../src/features/account-read/overview';
import { FullLevelReview } from '../../src/features/soul-discard/components/FullLevelReview';
import { defaultRulePresetsStore } from '../../src/features/soul-discard/model/rule-preset-builtins';
import {
  buildDiscardAccountKey,
  clearDiscardResultCache,
  flushDiscardResultCache,
  formatDiscardAnalyzedTime,
  readDiscardResultCache,
} from '../../src/features/soul-discard/services/discard-result-cache';
import { SoulDiscardPage } from '../../src/features/soul-discard/SoulDiscardPage';
import { discardSnapshot } from '../soul-discard-fixture';

describe('满级整理结果缓存自动恢复与原地单角色重读回调', () => {
  beforeEach(() => clearDiscardResultCache());

  it('切页卸载再重新挂载后自动恢复上次整理结果、手动保留、勾选与筛选状态', () => {
    const snapshot = discardSnapshot();
    const { unmount } = render(<FullLevelReview snapshot={snapshot} goToReading={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: '确认规则并分析' }));
    const firstCard = screen.getByRole('article', { name: '第1件破势1号位御魂' });
    fireEvent.click(within(firstCard).getByRole('button', { name: '手动保留' }));
    fireEvent.click(screen.getByLabelText('选择第2件破势1号位御魂'));
    fireEvent.click(screen.getByRole('button', { name: '1号位' }));
    expect(screen.getByText(/已选 1 件/)).toBeTruthy();
    expect(screen.getByRole('button', { name: '撤销本次保留（1）' })).toBeTruthy();

    /** 模拟切去其他页面后返回重新挂载。 */
    unmount();
    render(<FullLevelReview snapshot={snapshot} goToReading={vi.fn()} />);

    expect(screen.getByText(/已恢复上次整理结果 · \d{2}:\d{2}:\d{2}/)).toBeTruthy();
    expect(screen.getByRole('button', { name: '重新分析' })).toBeTruthy();
    expect(screen.getByText(/已选 1 件/)).toBeTruthy();
    expect(screen.getByRole('button', { name: '撤销本次保留（1）' })).toBeTruthy();
    expect(screen.queryByRole('article', { name: '第1件破势1号位御魂' })).toBeNull();
    expect(screen.getAllByRole('article')).toHaveLength(5);
  });

  it('快照 captured_at 或规则预设变更后保留上次结果不白屏，并给出温和提示与重新分析入口', () => {
    const snapshot = discardSnapshot();
    const [high, medium] = defaultRulePresetsStore().presets;
    const { unmount } = render(
      <FullLevelReview snapshot={snapshot} preset={medium} goToReading={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '确认规则并分析' }));
    fireEvent.click(screen.getByLabelText('选择第1件破势1号位御魂'));
    unmount();

    /** 模拟外部重新读取了更新时间戳的快照，再次进入页面。 */
    const newerSnapshot = { ...discardSnapshot(), captured_at: '2026-11-29T09:30:00Z' };
    const { rerender } = render(
      <FullLevelReview snapshot={newerSnapshot} preset={medium} goToReading={vi.fn()} />,
    );
    expect(screen.getAllByRole('article')).toHaveLength(6);
    expect(screen.getByText(/已选 0 件/)).toBeTruthy();
    expect(screen.getByText(/快照或规则已变更.*确认规则并分析/)).toBeTruthy();
    expect(screen.getByRole('button', { name: '确认规则并分析' })).toBeTruthy();

    /** 切换为另一套规则档位后仍温和提示；点击重新分析后刷新缓存。 */
    rerender(<FullLevelReview snapshot={newerSnapshot} preset={high} goToReading={vi.fn()} />);
    expect(screen.getByText(/快照或规则已变更.*确认规则并分析/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '确认规则并分析' }));
    expect(screen.queryByText(/快照或规则已变更/)).toBeNull();
    expect(screen.getByRole('button', { name: '重新分析' })).toBeTruthy();
  });

  it('不同账号缓存互相隔离、损坏本地存储安全兜底，且支持单账号清理与边界格式化', () => {
    const roleA = discardSnapshot();
    const roleB = { ...discardSnapshot(), short_id: 'other-role', name: '另一角色' };
    const { rerender } = render(<FullLevelReview snapshot={roleA} goToReading={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: '确认规则并分析' }));
    expect(readDiscardResultCache(buildDiscardAccountKey(roleA))).toBeTruthy();

    rerender(<FullLevelReview snapshot={roleB} goToReading={vi.fn()} />);
    expect(screen.queryByRole('article')).toBeNull();
    expect(screen.getByRole('button', { name: '确认规则并分析' })).toBeTruthy();

    /** 未分析角色 B 切回已分析角色 A 时也能自动恢复 A 的缓存。 */
    rerender(<FullLevelReview snapshot={roleA} goToReading={vi.fn()} />);
    expect(screen.getAllByRole('article')).toHaveLength(6);

    clearDiscardResultCache(buildDiscardAccountKey(roleA));
    expect(readDiscardResultCache(buildDiscardAccountKey(roleA))).toBeNull();
    localStorage.setItem('zaiji-soul-discard-cache-v1', '{broken-json');
    expect(readDiscardResultCache('1:test-role')).toBeNull();
    expect(buildDiscardAccountKey(null)).toBe('none');
    expect(buildDiscardAccountKey({ name: '仅名称角色' })).toBe('name:仅名称角色');
    expect(buildDiscardAccountKey({})).toBe('anonymous');
    expect(formatDiscardAnalyzedTime(Number.NaN)).toBe('');
  });

  it('连续勾选御魂卡时内存即时更新、localStorage 防抖合并写入不阻塞点击', () => {
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
    const snapshot = discardSnapshot();
    const { unmount } = render(<FullLevelReview snapshot={snapshot} goToReading={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: '确认规则并分析' }));
    const writesAfterAnalyze = setItemSpy.mock.calls.length;

    fireEvent.click(screen.getByLabelText('选择第1件破势1号位御魂'));
    fireEvent.click(screen.getByLabelText('选择第2件破势1号位御魂'));
    fireEvent.click(screen.getByLabelText('选择第3件破势1号位御魂'));
    expect(setItemSpy.mock.calls.length).toBe(writesAfterAnalyze);
    expect(readDiscardResultCache(buildDiscardAccountKey(snapshot))?.selectedIds).toHaveLength(3);

    flushDiscardResultCache();
    expect(setItemSpy.mock.calls.length).toBe(writesAfterAnalyze + 1);
    unmount();
    setItemSpy.mockRestore();
  });

  it('点击「重新读取角色」时优先触发 onRereadCurrentRole，未传入时回退 goToReading', () => {
    const snapshot = discardSnapshot();
    const account = {
      data: snapshot,
      snapshots: { 1: snapshot },
      activePid: 1,
      selectAccount: vi.fn(),
    } as unknown as AccountReadState;
    const goToReading = vi.fn();
    const onRereadCurrentRole = vi.fn();

    const { rerender } = render(
      <SoulDiscardPage
        account={account}
        goToReading={goToReading}
        onRereadCurrentRole={onRereadCurrentRole}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '重新读取角色' }));
    expect(onRereadCurrentRole).toHaveBeenCalledOnce();
    expect(goToReading).not.toHaveBeenCalled();

    rerender(<SoulDiscardPage account={account} goToReading={goToReading} />);
    fireEvent.click(screen.getByRole('button', { name: '重新读取角色' }));
    expect(goToReading).toHaveBeenCalledOnce();
  });
});
