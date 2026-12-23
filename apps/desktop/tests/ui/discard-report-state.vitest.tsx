/** @file 验证库存筛选缓存随人工保留更新，批次索引保留实际选择顺序和游戏状态。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { FullLevelReview } from '../../src/features/soul-discard/components/FullLevelReview';
import { clearDiscardResultCache } from '../../src/features/soul-discard/services/discard-result-cache';
import { discardSnapshot } from '../soul-discard-fixture';

beforeEach(() => clearDiscardResultCache());

it('人工保留与撤销后立即更新候选，切换筛选条件不会复用过期结果', () => {
  render(<FullLevelReview snapshot={discardSnapshot()} goToReading={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: '确认规则并分析' }));
  const card = screen.getByRole('article', { name: '第1件破势1号位御魂' });
  fireEvent.click(within(card).getByRole('button', { name: '手动保留' }));
  expect(screen.queryByRole('article', { name: '第1件破势1号位御魂' })).toBeNull();
  expect(screen.getAllByRole('article')).toHaveLength(5);
  fireEvent.click(screen.getByRole('button', { name: '撤销本次保留（1）' }));
  expect(screen.getAllByRole('article')).toHaveLength(6);
  fireEvent.click(screen.getByRole('button', { name: '2号位' }));
  expect(screen.queryByRole('article')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '全部号位' }));
  expect(screen.getAllByRole('article')).toHaveLength(6);
});

it('多件复核及导出保持玩家选择顺序，状态提示与属性始终对应同一实例', async () => {
  const snapshot = discardSnapshot();
  snapshot.souls![2].lock = true;
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  render(<FullLevelReview snapshot={snapshot} goToReading={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: '确认规则并分析' }));
  fireEvent.click(screen.getByLabelText('选择第3件破势1号位御魂'));
  fireEvent.click(screen.getByLabelText('选择第1件破势1号位御魂'));
  fireEvent.click(screen.getByRole('button', { name: '复核已选 (2)' }));
  fireEvent.click(screen.getByLabelText(/我已核对所选御魂/));
  fireEvent.click(screen.getByRole('button', { name: '复制复核清单' }));
  await vi.waitFor(() => expect(writeText).toHaveBeenCalledOnce());
  const report: unknown = JSON.parse(String(writeText.mock.calls[0][0]));
  expect(report).toMatchObject({
    gameStates: [
      { uid: 'piece-2', notes: ['游戏内已锁定'] },
      { uid: 'piece-0', notes: [] },
    ],
    pieces: [
      { uid: 'piece-2', soul: { randomAttrs: { speedAdditionVal: 1.7 } } },
      { uid: 'piece-0', soul: { randomAttrs: { speedAdditionVal: 1.5 } } },
    ],
  });
});
