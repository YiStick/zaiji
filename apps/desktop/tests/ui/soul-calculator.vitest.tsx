/** @file 验证双栏工作台四卡布局、式神选择、15项指标、套装与2/4/6胶囊、额外属性与校验。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { AccountReadState } from '../../src/features/account-read/overview';
import {
  heroReferences,
  referenceRarity,
} from '../../src/features/soul-calculator/model/hero-reference';
import { resultCacheKey } from '../../src/features/soul-calculator/model/result-cache';
import { SoulCalculatorPage } from '../../src/features/soul-calculator/SoulCalculatorPage';
import {
  commitNumberInput,
  getChoiceTrigger,
  openChoiceMenu,
  selectChoiceOption,
} from './ui-test-helpers';

/** 页面所需最小快照。 */
const account = {
  data: { name: '测试角色', souls: [] },
  snapshots: {},
  activePid: 1,
  selectAccount: vi.fn(),
  historyView: false,
} as unknown as AccountReadState;

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.removeItem(resultCacheKey);
});

it('覆盖官网全部稀有度及联动式神，工作台按顶部式神行与下方三列清晰分区', () => {
  expect(heroReferences).toHaveLength(277);
  expect(
    heroReferences.every((hero) =>
      ['UR', 'SP', 'SSR', 'SR', 'R', 'N'].includes(referenceRarity(hero.name)),
    ),
  ).toBe(true);
  const { container } = render(<SoulCalculatorPage account={account} goToReading={vi.fn()} />);
  const headerBand = container.querySelector('.z-workbench-header-band')?.firstElementChild;
  expect(headerBand?.getAttribute('aria-label')).toBe('式神基础面板');
  const cols = container.querySelector('.z-workbench-columns')?.children;
  expect(Array.from(cols ?? []).map((card) => card.getAttribute('aria-label'))).toEqual([
    '计算目标与口径',
    '套装与主属性',
    '属性区间与额外属性',
  ]);
  expect(container.querySelector('.sc-topbar-actions .z-btn-primary')?.textContent).toBe(
    '开始计算',
  );
  const panel = screen.getByRole('region', { name: '式神基础面板' });
  const allList = openChoiceMenu('选择式神参考面板', panel);
  const allOptions = within(allList).getAllByRole('option');
  /** 顶部置顶默认式神须佐之男与手动填写，随后按 UR→SP→SSR→SR→R→N 排列且每项含头像。 */
  expect(allOptions[0]?.textContent).toContain('须佐之男（SSR）');
  expect(allOptions[0]?.querySelector('img')).not.toBeNull();
  expect(allOptions[1]?.textContent).toContain('手动填写');
  expect(allOptions[2]?.textContent).toContain('（UR）');
  const urImg = allOptions[2]?.querySelector('img') as HTMLImageElement | null;
  expect(urImg?.getAttribute('src')).toBe('/assets/shikigami/611.webp');
  fireEvent.keyDown(within(panel).getByRole('combobox', { name: '选择式神参考面板' }), {
    key: 'Escape',
  });

  fireEvent.click(within(panel).getByRole('radio', { name: 'SR' }));
  const heroList = openChoiceMenu('选择式神参考面板', panel);
  expect(within(heroList).getByRole('option', { name: '朽木露琪亚（SR）' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '重置条件' }));
  expect(getChoiceTrigger('选择式神参考面板', panel).textContent).toContain('须佐之男');
});

it('无账号提供读取入口；手动空面板阻止提交，稀有度切换清除不匹配对象', () => {
  const go = vi.fn();
  const { rerender } = render(
    <SoulCalculatorPage account={{ ...account, data: null }} goToReading={go} />,
  );
  fireEvent.click(screen.getByRole('button', { name: '前往数据档案' }));
  expect(go).toHaveBeenCalledOnce();
  rerender(<SoulCalculatorPage account={account} goToReading={go} />);
  fireEvent.click(screen.getByRole('radio', { name: 'R' }));
  expect(getChoiceTrigger('选择式神参考面板').textContent?.trim()).toBe('手动填写');
  fireEvent.click(screen.getByRole('button', { name: '开始计算' }));
  expect(screen.getByRole('alert').textContent).toContain('基础面板');
});

it('2/4/6主属性胶囊随目标联动，套装方向过滤，11项额外属性折叠且上下限实时校验', () => {
  render(<SoulCalculatorPage account={account} goToReading={vi.fn()} />);
  const slot2 = screen.getByRole('group', { name: '2 号位主属性' });
  const slot4 = screen.getByRole('group', { name: '4 号位主属性' });
  const slot6 = screen.getByRole('group', { name: '6 号位主属性' });
  expect(within(slot2).getByRole('button', { name: '攻击加成' }).getAttribute('aria-pressed')).toBe(
    'true',
  );
  expect(within(slot4).getByRole('button', { name: '攻击加成' }).getAttribute('aria-pressed')).toBe(
    'true',
  );
  expect(within(slot6).getByRole('button', { name: '暴击' }).getAttribute('aria-pressed')).toBe(
    'true',
  );
  expect(within(slot6).getByRole('button', { name: '暴击伤害' }).getAttribute('aria-pressed')).toBe(
    'true',
  );

  selectChoiceOption('计算目标', '最高速度');
  expect(within(slot2).getByRole('button', { name: '速度' }).getAttribute('aria-pressed')).toBe(
    'true',
  );
  fireEvent.click(screen.getByLabelText('切换目标联动主属性'));
  selectChoiceOption('计算目标', '护盾量');
  expect(within(slot2).getByRole('button', { name: '速度' }).getAttribute('aria-pressed')).toBe(
    'true',
  );

  selectChoiceOption('套装方向 1', '防御套');
  const list = openChoiceMenu('套装 1');
  expect(
    within(list)
      .getByRole('option', { name: /招财猫/ })
      .querySelector('img')
      ?.getAttribute('src'),
  ).toBe('/assets/souls/300010.png');
  expect(within(list).queryByRole('option', { name: /破势/ })).toBeNull();
  fireEvent.click(within(list).getByRole('option', { name: /招财猫/ }));

  const boundsCol = screen.getByRole('region', { name: '属性区间与额外属性' });
  expect((screen.getByLabelText('限制 1 下限') as HTMLInputElement).value).toBe('100');
  const extraToggle = within(boundsCol).getByRole('button', { name: /额外属性/ });
  expect(extraToggle.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(extraToggle);
  expect(extraToggle.getAttribute('aria-expanded')).toBe('true');
  expect(boundsCol.querySelectorAll('.ebp-grid input')).toHaveLength(11);
  commitNumberInput(within(boundsCol).getByLabelText('额外固定攻击'), '450');
  fireEvent.click(within(boundsCol).getByRole('button', { name: '全部归零' }));
  expect((within(boundsCol).getByLabelText('额外固定攻击') as HTMLInputElement).value).toBe('0');

  commitNumberInput(screen.getByLabelText('限制 1 下限'), '120');
  commitNumberInput(screen.getByLabelText('限制 1 上限'), '50');
  expect(within(boundsCol).getByRole('alert').textContent).toContain('下限不能大于上限');
  expect((screen.getByRole('button', { name: '开始计算' }) as HTMLButtonElement).disabled).toBe(
    true,
  );
  fireEvent.click(screen.getByRole('button', { name: '清除限制 1 的范围' }));
  expect(within(boundsCol).queryByRole('alert')).toBeNull();
  expect((screen.getByRole('button', { name: '开始计算' }) as HTMLButtonElement).disabled).toBe(
    false,
  );
});
