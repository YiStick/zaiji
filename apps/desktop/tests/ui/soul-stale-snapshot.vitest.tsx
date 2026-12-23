/** @file 验证旧快照重新读取后按原配方计算首领御魂。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { useAccountRead } from '../../src/features/account-read/hooks/useAccountRead';
import { SoulCalculatorPage } from '../../src/features/soul-calculator/SoulCalculatorPage';
import type { SearchOptions } from '../../src/features/soul-calculator/model/search';
import { searchSouls } from '../../src/features/soul-calculator/model/search';
import type { SoulRecord } from '../../src/shared/types/account-types';
import { getChoiceTrigger, selectChoiceOption } from './ui-test-helpers';

/** 四件破势、两件缺少固有属性的旧版荒骷髅。 */
const oldSouls: SoulRecord[] = Array.from({ length: 6 }, (_, index) => ({
  uid: String(index),
  equipId: (index + 11) * 10000 + 6,
  suitId: index < 4 ? 300030 : 300052,
  strongLevel: 15,
  baseAttrs:
    index === 1 || index === 3
      ? { attackAdditionRate: 0.55 }
      : index === 5
        ? { critPowerAdditionVal: 0.89 }
        : {},
  randomAttrs: { critRateAdditionVal: 0.1 },
}));
/** 页面所需的最小账号状态。 */
const account = {
  data: { name: '测试角色', souls: oldSouls },
  snapshots: {},
  activePid: 1,
  selectAccount: vi.fn(),
  historyView: false,
} as unknown as ReturnType<typeof useAccountRead>;

afterEach(() => {
  vi.unstubAllGlobals();
});

it('缺失固有属性时引导重读；新快照保持配方并获得真实满暴方案', () => {
  /** 工作线程替身执行真实搜索，验证页面和搜索链路。 */
  class FakeWorker {
    onmessage: ((event: MessageEvent) => void) | null = null;
    onerror: (() => void) | null = null;
    postMessage(input: { souls: SoulRecord[]; options: SearchOptions }) {
      this.onmessage?.({
        data: { type: 'result', outcome: searchSouls(input.souls, input.options) },
      } as MessageEvent);
    }
    terminate() {
      return undefined;
    }
  }
  vi.stubGlobal('Worker', FakeWorker);
  const go = vi.fn();
  const { rerender } = render(<SoulCalculatorPage account={account} goToReading={go} />);
  selectChoiceOption('套装 1', /破势/);
  selectChoiceOption('套装 2', /荒骷髅/);
  fireEvent.click(screen.getByRole('button', { name: '开始计算' }));
  expect(screen.getByRole('alert').textContent).toContain('2 件御魂缺少固有属性');
  expect(screen.queryByText('当前找到的 1 套方案')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '前往数据档案' }));
  expect(go).toHaveBeenCalledOnce();
  const souls = oldSouls.map((soul, index) => (index < 4 ? soul : { ...soul, singleAttr: 4 }));
  rerender(
    <SoulCalculatorPage
      account={{ ...account, data: { ...account.data!, souls } }}
      goToReading={go}
    />,
  );
  expect(getChoiceTrigger('套装 1').textContent).toContain('破势');
  expect(getChoiceTrigger('套装 2').textContent).toContain('荒骷髅');
  fireEvent.click(screen.getByRole('button', { name: '开始计算' }));
  expect(screen.getByText('当前找到的 1 套方案')).toBeTruthy();
  expect(screen.getAllByText('固有属性：暴击 +8%')).toHaveLength(2);
});
