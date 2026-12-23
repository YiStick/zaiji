/** @file 验证旧快照、重新读取和保留御魂配方的完整界面流程。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { beforeAll, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';
import { saveArchive } from '../../src/features/account-read/services/archive-store';
import type { SearchOptions } from '../../src/features/soul-calculator/model/search';
import { searchSouls } from '../../src/features/soul-calculator/model/search';
import type { SoulRecord } from '../../src/shared/types/account-types';
import { getChoiceTrigger, selectChoiceOption, waitForDialogClosed } from './ui-test-helpers';

/** 桥接替身返回同一角色的新版快照。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn(), listen: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: bridge.listen }));

/** 真实档案页、检测弹框与计算页的覆盖率转换先完成，交互用例仍通过应用导航进入。 */
beforeAll(async () => {
  await Promise.all([
    import('../../src/app/ReadingPage'),
    import('../../src/features/account-read/components/AccountConnectionDialog'),
    import('../../src/features/soul-calculator/SoulCalculatorPage'),
  ]);
});

it('读取新快照后保留四加二配方并计算首领固有属性', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  localStorage.clear();
  localStorage.setItem('zaiji-startup-page-v1', 'reading');
  /** 旧快照与新快照拥有相同实例，只有新版读取到首领单件属性。 */
  const old: SoulRecord[] = Array.from({ length: 6 }, (_, index) => ({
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
  const fresh = old.map((soul, index) => (index < 4 ? soul : { ...soul, singleAttr: 4 }));
  const snapshot = {
    name: '测试角色',
    server_id: 1,
    short_id: 2,
    captured_at: '2026-10-31T00:00:00Z',
    heroes: [],
    souls: old,
    items: [],
    realm_cards: [],
  };
  await saveArchive({ id: 'old', accountKey: '1:2', savedAt: snapshot.captured_at, snapshot });
  bridge.listen.mockResolvedValue(vi.fn());
  bridge.invoke.mockImplementation(async (command: string) => {
    if (command === 'list_game_clients') return [{ pid: 10 }];
    if (command === 'read_batch_players')
      return [
        {
          pid: 10,
          state: 'success',
          data: { ...snapshot, souls: fresh, captured_at: '2026-11-01T00:00:00Z' },
        },
      ];
    throw new Error('未知测试命令');
  });
  /** 工作线程替身使用真实搜索算法。 */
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
  render(<App />);
  await screen.findByText('测试角色');
  fireEvent.click(screen.getByRole('button', { name: '数据分析' }));
  fireEvent.click(screen.getByRole('button', { name: '御魂计算' }));
  await waitFor(() => expect(getChoiceTrigger('套装 1')).toBeTruthy());
  selectChoiceOption('套装 1', /破势/);
  selectChoiceOption('套装 2', /荒骷髅/);
  fireEvent.click(screen.getByRole('button', { name: '开始计算' }));
  expect(screen.getByRole('alert').textContent).toContain('2 件御魂缺少固有属性');
  fireEvent.click(screen.getByRole('button', { name: '前往数据档案' }));
  fireEvent.click(await screen.findByRole('button', { name: /检测游戏客户端/ }));
  await screen.findByText('阴阳师客户端 1');
  fireEvent.click(screen.getByRole('button', { name: /读取账号/ }));
  await screen.findByText('读取完成 · 1 个已更新 · 0 个失败');
  fireEvent.click(screen.getByRole('button', { name: '关闭' }));
  fireEvent.click(screen.getByRole('button', { name: '御魂计算' }));
  expect(getChoiceTrigger('套装 1').textContent).toContain('破势');
  expect(getChoiceTrigger('套装 2').textContent).toContain('荒骷髅');
  fireEvent.click(screen.getByRole('button', { name: '开始计算' }));
  expect(screen.getByText('当前找到的 1 套方案')).toBeTruthy();
  expect(screen.getAllByText('固有属性：暴击 +8%')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: '展开全部方案' }));
  expect(screen.getByRole('dialog', { name: '御魂计算结果' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '关闭御魂计算结果' }));
  await waitForDialogClosed('dialog', '御魂计算结果');
  fireEvent.click(screen.getByRole('button', { name: '帮助' }));
  fireEvent.click(screen.getByRole('button', { name: '御魂计算' }));
  selectChoiceOption('计算目标', '最高速度');
  fireEvent.click(screen.getByRole('button', { name: '查看上次结果' }));
  expect(screen.getByRole('dialog', { name: '御魂计算结果' }).textContent).toContain(
    '按伤害输出从高到低排列',
  );
  expect(screen.getByRole('dialog', { name: '御魂计算结果' }).textContent).toContain(
    '当前条件已修改',
  );
  vi.unstubAllGlobals();
});
