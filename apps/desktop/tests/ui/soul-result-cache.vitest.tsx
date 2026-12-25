/** @file 验证结果实时呈现在右侧工作台且按旧口径缓存，改条件、切账号、重挂载及失败均不清空。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { AccountReadState } from '../../src/features/account-read/overview';
import { resultCacheKey } from '../../src/features/soul-calculator/model/result-cache';
import { SoulCalculatorPage } from '../../src/features/soul-calculator/SoulCalculatorPage';
import { cachedOutcome } from '../soul-cache-fixture';
import { selectChoiceOption, waitForDialogClosed } from './ui-test-helpers';

/** 仅模拟 Worker 传递真实结构，不访问游戏。 */
class ResultWorker {
  static fail = false;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage(): void {
    if (ResultWorker.fail) this.onerror?.();
    else this.onmessage?.({ data: { type: 'result', outcome: cachedOutcome } } as MessageEvent);
  }
  terminate(): void {}
}

/** 虚构账号最小状态。 */
const account = {
  data: { name: '缓存来源角色', souls: [] },
  snapshots: {},
  activePid: 1,
  historyView: false,
  selectAccount: vi.fn(),
} as unknown as AccountReadState;

afterEach(() => {
  localStorage.removeItem(resultCacheKey);
  vi.unstubAllGlobals();
  ResultWorker.fail = false;
});

it('完成时自动弹出超宽结果弹框；改条件保留旧口径，重挂载与失败不清空并可通过顶栏胶囊重开', async () => {
  vi.stubGlobal('Worker', ResultWorker);
  const first = render(<SoulCalculatorPage account={account} goToReading={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: '开始计算' }));
  const firstModal = screen.getByRole('dialog', { name: '御魂计算结果' });
  expect(firstModal.textContent).toContain('缓存来源角色');
  expect(firstModal.textContent).toContain('按伤害输出从高到低排列');
  fireEvent.click(within(firstModal).getByRole('button', { name: '返回修改条件' }));
  await waitForDialogClosed('dialog', '御魂计算结果');

  selectChoiceOption('计算目标', '最高速度');
  expect(screen.getByText('条件已变更')).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: '查看上次结果' }));
  const modal = screen.getByRole('dialog', { name: '御魂计算结果' });
  expect(modal.textContent).toContain('当前条件已修改');
  expect(modal.textContent).toContain('按伤害输出从高到低排列');
  fireEvent.click(within(modal).getByRole('button', { name: '关闭御魂计算结果' }));
  await waitForDialogClosed('dialog', '御魂计算结果');

  first.unmount();
  render(
    <SoulCalculatorPage
      account={{ ...account, data: { name: '另一个角色', souls: [] } }}
      goToReading={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: '查看上次结果' }));
  expect(screen.getByRole('dialog', { name: '御魂计算结果' }).textContent).toContain(
    '缓存来源角色',
  );
  fireEvent.click(screen.getByRole('button', { name: '关闭御魂计算结果' }));
  await waitForDialogClosed('dialog', '御魂计算结果');

  ResultWorker.fail = true;
  fireEvent.click(screen.getByRole('button', { name: '重新计算' }));
  expect(screen.getByRole('alert').textContent).toContain('计算线程发生错误');
  fireEvent.click(screen.getByRole('button', { name: '查看上次结果' }));
  expect(screen.getByRole('dialog', { name: '御魂计算结果' }).textContent).toContain(
    '缓存来源角色',
  );
  fireEvent.click(
    within(screen.getByRole('dialog', { name: '御魂计算结果' })).getByRole('button', {
      name: '关闭御魂计算结果',
    }),
  );
  await waitForDialogClosed('dialog', '御魂计算结果');

  ResultWorker.fail = false;
  selectChoiceOption('计算目标', '防御输出');
  fireEvent.click(screen.getByRole('button', { name: '重新计算' }));
  const updated = screen.getByRole('dialog', { name: '御魂计算结果' });
  expect(updated.textContent).toContain('另一个角色');
  expect(updated.textContent).toContain('按防御输出从高到低排列');
});
