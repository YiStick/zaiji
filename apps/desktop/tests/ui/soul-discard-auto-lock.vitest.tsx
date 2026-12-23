/** @file 核验游戏满级自动锁定库存可见候选并可复制复核清单，状态提示与游戏实际值均保留。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { FullLevelReview } from '../../src/features/soul-discard/components/FullLevelReview';
import { discardSnapshot } from '../soul-discard-fixture';

it('锁定和装备不再让列表归零，复核清单保留实际状态并明确不改游戏', async () => {
  const snapshot = discardSnapshot();
  snapshot.souls = snapshot.souls!.map((soul) => ({ ...soul, lock: true }));
  snapshot.souls![0].inHero = true;
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  render(<FullLevelReview snapshot={snapshot} goToReading={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: '确认规则并分析' }));
  expect(screen.getAllByRole('article')).toHaveLength(6);
  const card = screen.getByRole('article', { name: '第1件破势1号位御魂' });
  expect(within(card).getByText('游戏内已锁定')).toBeTruthy();
  expect(within(card).getByText('当前装备')).toBeTruthy();
  fireEvent.click(within(card).getByLabelText('选择第1件破势1号位御魂'));
  fireEvent.click(screen.getByRole('button', { name: '复核已选 (1)' }));
  expect(screen.getByText(/本工具不会解锁、卸下或弃置御魂/)).toBeTruthy();
  fireEvent.click(screen.getByLabelText(/我已核对所选御魂/));
  fireEvent.click(screen.getByRole('button', { name: '复制复核清单' }));
  await vi.waitFor(() => expect(writeText).toHaveBeenCalledOnce());
  const report: unknown = JSON.parse(String(writeText.mock.calls[0][0]));
  expect(report).toMatchObject({
    gameStatePolicy: '仅排除方案中；锁定、装备、收藏、已弃置为只读提示，不修改游戏状态',
    gameStates: [{ uid: 'piece-0', notes: ['游戏内已锁定', '当前装备'] }],
    pieces: [{ soul: { lock: true, inHero: true, inPlan: false } }],
  });
  expect(snapshot.souls!.every((soul) => soul.lock === true)).toBe(true);
});
