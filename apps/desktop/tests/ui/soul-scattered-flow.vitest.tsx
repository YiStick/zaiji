/** @file 用真实搜索器验证切为散件清空套装限制，工作台与弹框均正确展示前十五套满暴结果。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { AccountReadState } from '../../src/features/account-read/overview';
import { SoulCalculatorPage } from '../../src/features/soul-calculator/SoulCalculatorPage';
import { resultCacheKey } from '../../src/features/soul-calculator/model/result-cache';
import { searchSouls } from '../../src/features/soul-calculator/model/search';
import type { SearchOptions } from '../../src/features/soul-calculator/model/search-types';
import type { SoulRecord } from '../../src/shared/types/account-types';
import { scatterInventory } from '../soul-scatter-fixture';
import { getChoiceTrigger, selectChoiceOption, waitForDialogClosed } from './ui-test-helpers';

/** 线程替身使用正式算法，命令请求可供核对。 */
const requests: SearchOptions[] = [];
class SearchWorker {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage(input: { souls: SoulRecord[]; options: SearchOptions }): void {
    requests.push(input.options);
    this.onmessage?.({
      data: { type: 'result', outcome: searchSouls(input.souls, input.options) },
    } as MessageEvent);
  }
  terminate(): void {}
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.removeItem(resultCacheKey);
});

it('由具体套装切为散件清空限制、件数置灰，真实算法在工作台与弹框均展示十五套', async () => {
  vi.stubGlobal('Worker', SearchWorker);
  requests.length = 0;
  const account = {
    data: { name: '虚构回归角色', souls: scatterInventory(4) },
    snapshots: {},
    activePid: 1,
    selectAccount: vi.fn(),
    historyView: false,
  } as unknown as AccountReadState;
  render(<SoulCalculatorPage account={account} goToReading={vi.fn()} />);

  selectChoiceOption('套装 1', /破势/);
  expect(getChoiceTrigger('套装 1 至少件数').disabled).toBe(false);

  for (const index of [1, 2]) {
    selectChoiceOption(`套装方向 ${index}`, '散件');
    expect(getChoiceTrigger(`套装 ${index}`).textContent?.trim()).toBe('不限');
    expect(getChoiceTrigger(`套装 ${index} 至少件数`).disabled).toBe(true);
  }

  fireEvent.click(screen.getByRole('button', { name: '开始计算' }));
  expect(requests[0].sets).toEqual([]);
  expect(requests[0].constraints).toEqual([{ metric: 'crit', min: 1, max: null }]);
  expect(screen.getByText('当前找到的 15 套方案')).toBeTruthy();

  const candTabs = within(screen.getByRole('tablist', { name: '候选方案切换' })).getAllByRole(
    'tab',
  );
  expect(candTabs).toHaveLength(15);
  fireEvent.click(candTabs[1]);
  expect(candTabs[1].getAttribute('aria-selected')).toBe('true');

  fireEvent.click(screen.getByRole('button', { name: '展开全部方案' }));
  const dialog = screen.getByRole('dialog', { name: '御魂计算结果' });
  expect(dialog.querySelectorAll('.soul-solution')).toHaveLength(15);
  fireEvent.click(screen.getByRole('button', { name: '关闭御魂计算结果' }));
  await waitForDialogClosed('dialog', '御魂计算结果');
  expect(screen.getByRole('button', { name: '查看上次结果' })).toBeTruthy();
});
