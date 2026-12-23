/** @file 从养成规划打开合成推荐，验证直出合成顺序、两级目标栏、折叠模拟与顶栏角色切换。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';
import { saveArchive } from '../../src/features/account-read/services/archive-store';
import { selectChoiceOption } from './ui-test-helpers';

/** 原生命令以空结果替代，只使用测试角色库存。 */
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => []) }));

afterEach(() => vi.unstubAllGlobals());

it('按顶栏选中的最新角色直出合成顺序、两级目标与折叠模拟，并区分空库存及未读取', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  localStorage.clear();
  /** capturedAt 是三份测试档案的采集时刻，角色用独立身份存储。 */
  const capturedAt = '2026-11-26T04:24:00Z';
  await saveArchive({
    id: 'synthesis-a',
    accountKey: '1:1101',
    savedAt: capturedAt,
    snapshot: {
      name: '合成样例甲',
      server_id: 1,
      short_id: 1101,
      captured_at: capturedAt,
      realm_cards: [
        { uid: 'base', itemId: 200015 },
        { uid: 'low-one', itemId: 200011 },
        { uid: 'low-two', itemId: 200021 },
        { uid: 'kept', itemId: 200035 },
      ],
    },
  });
  await saveArchive({
    id: 'synthesis-b',
    accountKey: '1:1102',
    savedAt: capturedAt,
    snapshot: { name: '合成样例乙', server_id: 1, short_id: 1102, realm_cards: [] },
  });
  await saveArchive({
    id: 'synthesis-c',
    accountKey: '1:1103',
    savedAt: capturedAt,
    snapshot: { name: '合成样例丙', server_id: 1, short_id: 1103 },
  });

  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: '养成规划' }));
  fireEvent.click(screen.getByRole('button', { name: '结界卡合成' }));
  await screen.findByRole('heading', { name: '结界卡合成', level: 1 }, { timeout: 4000 });
  await screen.findByRole('button', { name: '切换角色' });

  /** main 与 breadcrumbs 确认页面位于养成规划子菜单且共用顶部角色切换。 */
  const main = screen.getByRole('main');
  const breadcrumbs = screen.getByRole('navigation', { name: '面包屑' });
  expect(within(breadcrumbs).getByText('养成规划')).toBeTruthy();
  expect(within(breadcrumbs).getByText('结界卡合成')).toBeTruthy();
  expect(screen.getAllByRole('button', { name: '切换角色' })).toHaveLength(1);

  switchRole('合成样例甲');
  /** 库存推荐首屏直接展示合成顺序列表、首步高亮、目的与预期结果及三槽图标。 */
  const stepList = within(main).getByRole('list', { name: '合成顺序' });
  expect(within(stepList).getByText('第 1 步')).toBeTruthy();
  expect(within(stepList).getByText('建议先合')).toBeTruthy();
  expect(within(stepList).getByText('合成目的')).toBeTruthy();
  expect(within(stepList).getByText('预期结果')).toBeTruthy();
  expect(within(stepList).getByRole('list', { name: '第 1 步材料槽位' })).toBeTruthy();
  expect(stepList.querySelectorAll('img').length).toBeGreaterThanOrEqual(3);
  expect(within(main).getByText('原库存可做').parentElement?.textContent).toContain('1 次');
  expect(within(main).getByRole('region', { name: '库存快照' }).textContent).toContain('4 张');

  /** 合成模拟与试算默认折叠，折叠头透出区间，展开后可试算首手产物。 */
  const simSummary = within(main).getByText('合成模拟与试算');
  const simDetails = simSummary.closest('details');
  expect(simDetails?.open).toBe(false);
  expect(await within(simSummary.parentElement!).findByText(/全程/)).toBeTruthy();
  fireEvent.click(simSummary);
  const simulation = within(simDetails!);
  expect(simulation.getByText('0 次')).toBeTruthy();
  selectChoiceOption('首手产物', '5 星太鼓', simDetails!);
  expect(simulation.getByText('首手完成后，当前材料没有可续合的配方。')).toBeTruthy();
  expect(simulation.getByText('新增留用太鼓').parentElement?.textContent).toContain('1 张');

  /** 游戏内方案页导入分享码后，切回库存推荐可直接看到步骤对应的游戏方案。 */
  fireEvent.click(within(main).getByRole('tab', { name: '游戏内方案' }));
  expect(within(main).getByText('还没有游戏方案')).toBeTruthy();
  fireEvent.click(within(main).getByRole('button', { name: '导入方案码' }));
  const dialog = within(screen.getByRole('dialog', { name: '导入游戏方案' }));
  const input = dialog.getByRole('textbox', { name: '方案码' });
  fireEvent.change(input, { target: { value: '无效示例' } });
  fireEvent.click(dialog.getByRole('button', { name: '保存游戏方案' }));
  expect(dialog.getByRole('alert').textContent).toContain('完整结界卡方案码');
  fireEvent.change(input, { target: { value: 'FREEDAw=|5rWL6K+V5LqU5pif5pa55qGI' } });
  fireEvent.click(dialog.getByRole('button', { name: '保存游戏方案' }));
  expect(within(main).getByRole('heading', { name: '测试五星方案' })).toBeTruthy();
  const readyButton = within(main).getByRole('button', { name: '方案已齐全' });
  expect(readyButton.hasAttribute('disabled')).toBe(true);
  expect(readyButton.getAttribute('title')).toBe('现有方案已覆盖本批配方。');
  expect(within(main).queryByRole('region', { name: '缺失方案' })).toBeNull();

  fireEvent.click(within(main).getByRole('tab', { name: '库存推荐' }));
  expect(
    within(within(main).getByRole('list', { name: '合成顺序' })).getByText(
      '第 1 条 · 测试五星方案',
    ),
  ).toBeTruthy();

  /** 两级目标栏直出分段按钮与正向保留开关，按角色独立持久化。 */
  const targetGroup = within(main).getByRole('radiogroup', { name: '目标卡种' });
  const strategyGroup = within(main).getByRole('radiogroup', { name: '合成策略' });
  fireEvent.click(within(targetGroup).getByRole('radio', { name: /斗鱼/ }));
  fireEvent.click(within(strategyGroup).getByRole('radio', { name: /多 6 星/ }));
  expect(within(main).getByText('4 星释放冲 6')).toBeTruthy();
  fireEvent.click(within(main).getByRole('checkbox', { name: /同时保留 5–6 星太鼓/ }));
  expect(within(main).getByText('5–6 星太鼓可作材料')).toBeTruthy();

  /** 切到空库存角色恢复默认两级偏好。 */
  switchRole('合成样例乙');
  expect(
    within(within(main).getByRole('radiogroup', { name: '目标卡种' }))
      .getByRole('radio', { name: /太鼓/ })
      .getAttribute('aria-checked'),
  ).toBe('true');
  expect(
    within(within(main).getByRole('radiogroup', { name: '合成策略' }))
      .getByRole('radio', { name: /多数量/ })
      .getAttribute('aria-checked'),
  ).toBe('true');
  expect(within(main).getByText('当前库存没有可排的配方。')).toBeTruthy();
  expect(within(main).getByRole('region', { name: '库存快照' }).textContent).toContain('0 张');

  /** 切回甲角色，保留其多 6 星 + 斗鱼 + 释放太鼓设置，再切回太鼓时自动恢复保护副卡。 */
  switchRole('合成样例甲');
  expect(
    within(within(main).getByRole('radiogroup', { name: '目标卡种' }))
      .getByRole('radio', { name: /斗鱼/ })
      .getAttribute('aria-checked'),
  ).toBe('true');
  expect(
    within(within(main).getByRole('radiogroup', { name: '合成策略' }))
      .getByRole('radio', { name: /多 6 星/ })
      .getAttribute('aria-checked'),
  ).toBe('true');
  expect(
    within(main).getByRole('checkbox', { name: /5–6 星太鼓可作材料/, checked: false }),
  ).toBeTruthy();
  fireEvent.click(
    within(within(main).getByRole('radiogroup', { name: '目标卡种' })).getByRole('radio', {
      name: /太鼓/,
    }),
  );
  expect(
    within(main).getByRole('checkbox', { name: /同时保留 5–6 星斗鱼/, checked: true }),
  ).toBeTruthy();

  /** 切到未读取结界卡角色显示空态并可跳转数据档案。 */
  switchRole('合成样例丙');
  expect(within(main).getByRole('heading', { name: '尚未读取结界卡' })).toBeTruthy();
  expect(within(main).queryByText('合成模拟与试算')).toBeNull();
  fireEvent.click(within(main).getByRole('button', { name: '读取数据' }));
  expect(await within(main).findByRole('heading', { name: '数据档案', level: 1 })).toBeTruthy();
});

/** 切换共享的顶部角色。@param name 测试档案名称。@returns 无返回值。 */
function switchRole(name: string): void {
  selectChoiceOption('切换角色', new RegExp(name));
}
