/** @file 验证角色快照切换、人工保留、批次复制清单与三页签独立浏览。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { AccountReadState } from '../../src/features/account-read/overview';
import { FullLevelReview } from '../../src/features/soul-discard/components/FullLevelReview';
import { clearDiscardResultCache } from '../../src/features/soul-discard/services/discard-result-cache';
import { SoulDiscardPage } from '../../src/features/soul-discard/SoulDiscardPage';
import { discardSnapshot } from '../soul-discard-fixture';

beforeEach(() => clearDiscardResultCache());

it('同名同编号的新读取快照立即撤销旧报告和复核弹框', () => {
  const snapshot = discardSnapshot();
  const go = vi.fn();
  const { rerender } = render(<FullLevelReview snapshot={snapshot} goToReading={go} />);
  fireEvent.click(screen.getByRole('button', { name: '确认规则并分析' }));
  fireEvent.click(screen.getByLabelText('选择第1件破势1号位御魂'));
  fireEvent.click(screen.getByRole('button', { name: '复核已选 (1)' }));
  expect(screen.getByRole('dialog')).toBeTruthy();
  rerender(<FullLevelReview snapshot={structuredClone(snapshot)} goToReading={go} />);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByText(/旧报告与选择已失效/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '确认规则并分析' }));
  expect(screen.getByText(/已选 0 件/)).toBeTruthy();
});

it('人工保留取消选中，复核通过后复制手动弃置清单，不提供游戏内执行入口', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  render(<FullLevelReview snapshot={discardSnapshot()} goToReading={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: '确认规则并分析' }));
  fireEvent.click(screen.getByLabelText('选择第1件破势1号位御魂'));
  fireEvent.click(
    within(screen.getByRole('article', { name: '第1件破势1号位御魂' })).getByRole('button', {
      name: '手动保留',
    }),
  );
  expect(screen.getByText(/已选 0 件/)).toBeTruthy();
  fireEvent.click(screen.getByLabelText('选择第2件破势1号位御魂'));
  fireEvent.click(screen.getByRole('button', { name: '复核已选 (1)' }));
  expect((screen.getByRole('button', { name: '复制复核清单' }) as HTMLButtonElement).disabled).toBe(
    true,
  );
  expect(screen.queryByRole('button', { name: /游戏内标记弃置/ })).toBeNull();
  fireEvent.click(screen.getByLabelText(/我已核对所选御魂/));
  fireEvent.click(screen.getByRole('button', { name: '复制复核清单' }));
  await vi.waitFor(() => expect(writeText).toHaveBeenCalledOnce());
  const report: unknown = JSON.parse(String(writeText.mock.calls[0][0]));
  expect(report).toMatchObject({
    status: '用户筛选清单，需在游戏内手动处理',
    pieces: [{ uid: 'piece-1', soul: { randomAttrs: { speedAdditionVal: 1.6 } } }],
  });
  expect(await screen.findByText('已复制复核清单，请在游戏内核对后手动弃置。')).toBeTruthy();
});

it('没有角色时保留读取入口，三页签可正常切换至御魂规则与近半年博主方案码', () => {
  const account = {
    data: null,
    snapshots: {},
    activePid: null,
    selectAccount: vi.fn(),
  } as unknown as AccountReadState;
  const go = vi.fn();
  render(<SoulDiscardPage account={account} goToReading={go} />);
  expect(screen.getByRole('button', { name: '+15 满级整理' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '御魂规则' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '博主方案码（近半年）' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '前往数据档案' }));
  expect(go).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: '博主方案码（近半年）' }));
  expect(screen.getByLabelText('方案分类')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '御魂规则' }));
  expect(screen.getByRole('heading', { name: /御魂规则 · 可视化方案配置/ })).toBeTruthy();
});
