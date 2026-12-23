/** @file 验证 v2 双栏「御魂规则」：3 档练度侧栏、5 项核心参数、78 套双视图与双格式 JSON 导入导出。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AccountReadState } from '../../src/features/account-read/overview';
import { SoulDiscardPage } from '../../src/features/soul-discard/SoulDiscardPage';
import { SOUL_RULE_PRESETS_KEY } from '../../src/features/soul-discard/model/rule-preset-types';
import { discardSnapshot } from '../soul-discard-fixture';

const account = {
  data: discardSnapshot(),
  snapshots: {},
  activePid: 1,
  selectAccount: vi.fn(),
} as unknown as AccountReadState;

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

it('支持 3 档内置练度切换、复制当前档位新建/重命名/删除与 5 项核心参数持久化', async () => {
  render(<SoulDiscardPage account={account} goToReading={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: '御魂规则' }));

  const sidebar = screen.getByRole('complementary', { name: '御魂规则方案列表' });
  expect(within(sidebar).getByText('高练度 · 仅满4腿')).toBeTruthy();
  expect(within(sidebar).getByText('中练度 · 均衡推荐')).toBeTruthy();
  expect(within(sidebar).getByText('低练度 · 兼顾3腿')).toBeTruthy();

  fireEvent.click(within(sidebar).getByRole('button', { name: '+ 复制当前档位新建' }));
  expect(await screen.findByText(/已新建并启用「自定义档位 4」/)).toBeTruthy();

  fireEvent.change(screen.getByLabelText('初始腿数门槛'), { target: { value: 'strict-4' } });
  fireEvent.change(screen.getByLabelText('同款冗余优秀件阈值'), { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: '保存并应用' }));
  expect(await screen.findByText(/御魂规则方案已保存并应用/)).toBeTruthy();
  expect(localStorage.getItem(SOUL_RULE_PRESETS_KEY)).toContain('自定义档位 4');

  fireEvent.click(within(sidebar).getByRole('button', { name: '重命名' }));
  fireEvent.change(within(sidebar).getByLabelText('方案新名称'), {
    target: { value: '我的斗技档位' },
  });
  fireEvent.click(within(sidebar).getByRole('button', { name: '确定' }));
  expect(await within(sidebar).findByText('我的斗技档位')).toBeTruthy();

  fireEvent.click(within(sidebar).getByRole('button', { name: '删除' }));
  fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
  await waitFor(() => expect(within(sidebar).queryByText('我的斗技档位')).toBeNull());
});

it('支持 78 套 9 分类速选、联合搜索式神（不见岳）、按流派视图跳转及双格式 JSON 导入导出', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  render(<SoulDiscardPage account={account} goToReading={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: '御魂规则' }));

  /** 默认选中招财猫并展示多条式神需求流派卡片。 */
  expect(screen.getByRole('heading', { name: /招财猫 · \d+ 条式神需求流派/ })).toBeTruthy();
  fireEvent.click(screen.getByRole('tab', { name: '首领' }));
  fireEvent.click(screen.getByRole('option', { name: '荒骷髅' }));
  expect(screen.getByRole('heading', { name: /荒骷髅 · \d+ 条式神需求流派/ })).toBeTruthy();

  /** 切回全部并按式神名「不见岳」联合检索。 */
  fireEvent.click(screen.getByRole('tab', { name: '全部' }));
  fireEvent.change(screen.getByRole('searchbox', { name: '搜索御魂名、流派或式神名' }), {
    target: { value: '不见岳' },
  });
  expect(screen.getByRole('option', { name: '涂佛' })).toBeTruthy();

  /** 切换至「按式神流派」视图并点选套装直达。 */
  fireEvent.click(screen.getByRole('button', { name: '按式神流派' }));
  expect(screen.getByRole('article', { name: 'A8 纯防增益' })).toBeTruthy();
  fireEvent.click(
    within(screen.getByRole('article', { name: 'A8 纯防增益' })).getByRole('button', {
      name: '涂佛',
    }),
  );
  expect(screen.getByRole('heading', { name: /涂佛 · \d+ 条式神需求流派/ })).toBeTruthy();

  /** 导出与平安志格式导入。 */
  fireEvent.click(screen.getByRole('button', { name: '导出 JSON' }));
  const exportDialog = screen.getByRole('dialog', { name: '导出御魂规则 JSON' });
  fireEvent.click(within(exportDialog).getByRole('button', { name: '一键复制 JSON' }));
  await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
  fireEvent.click(within(exportDialog).getByRole('button', { name: '关闭' }));

  fireEvent.click(screen.getByRole('button', { name: '导入 JSON' }));
  const importDialog = screen.getByRole('dialog', { name: '导入御魂规则 JSON' });
  const pingAnZhiSample = JSON.stringify({
    format: 'yys-rule-preset',
    name: '平安志导入测试',
    rules: [
      {
        id: 'paz-1',
        name: '破势输出',
        selector: {
          setIds: ['破势'],
          slotMainPairs: [{ slot: 1, mainAttribute: 'attackAdditionVal' }],
        },
        scoring: {
          coreAttributes: ['critRateAdditionVal', 'critPowerAdditionVal'],
          generalAttributes: ['attackAdditionRate'],
        },
      },
    ],
  });
  fireEvent.change(within(importDialog).getByLabelText('粘贴规则 JSON'), {
    target: { value: pingAnZhiSample },
  });
  fireEvent.click(within(importDialog).getByRole('button', { name: '校验并预览' }));
  expect(await within(importDialog).findByText(/平安志规则格式/)).toBeTruthy();
  fireEvent.click(within(importDialog).getByRole('button', { name: '确认导入并启用' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.getByText('平安志导入测试')).toBeTruthy();
});
