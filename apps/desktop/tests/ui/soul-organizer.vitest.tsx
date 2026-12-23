/** @file 验证整理页 v2 名称、方案跳过、未读全提醒、档位切换失效与双色保留复查，彻底告别评分混淆。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { navigationGroups } from '../../src/app/navigation';
import type { AccountReadState } from '../../src/features/account-read/overview';
import { FullLevelReview } from '../../src/features/soul-discard/components/FullLevelReview';
import { defaultRulePresetsStore } from '../../src/features/soul-discard/model/rule-preset-builtins';
import { clearDiscardResultCache } from '../../src/features/soul-discard/services/discard-result-cache';
import { SoulDiscardPage } from '../../src/features/soul-discard/SoulDiscardPage';
import { discardSnapshot } from '../soul-discard-fixture';

beforeEach(() => clearDiscardResultCache());

it('页面和菜单同步为御魂整理，卡片仅展示有效强化次数并移除收益分与冗余概览', () => {
  const snapshot = discardSnapshot();
  const account = {
    data: snapshot,
    snapshots: { 1: snapshot },
    activePid: 1,
    historyView: true,
    selectAccount: vi.fn(),
  } as unknown as AccountReadState;
  render(<SoulDiscardPage account={account} goToReading={vi.fn()} />);
  expect(screen.getByRole('heading', { level: 1, name: '御魂整理' })).toBeTruthy();
  expect(screen.getByText(/本页列出未达到当前规则方案保留线的御魂/)).toBeTruthy();
  expect(screen.queryByText(/未强化胚子想批量弃置/)).toBeNull();
  expect(screen.queryByRole('button', { name: '查看博主方案码（近半年）' })).toBeNull();
  expect(screen.queryByText(/正在查看本地或历史快照/)).toBeNull();
  expect(screen.queryByRole('region', { name: '角色概览' })).toBeNull();
  expect(
    Object.values(navigationGroups)
      .flat()
      .find((item) => item.id === 'soul-discard')?.name,
  ).toBe('御魂整理');
  fireEvent.click(screen.getByRole('button', { name: '确认规则并分析' }));
  expect(screen.queryByText(/piece-/)).toBeNull();
  expect(screen.queryByText(/收益 \d+分/)).toBeNull();
  expect(screen.getAllByRole('article')).toHaveLength(6);
  expect(screen.getAllByText(/满4腿 · 有效强化 \d+\/5 次/)).toHaveLength(6);
  const kpiStrip = screen.getByLabelText('满级整理指标概览');
  expect(within(kpiStrip).getByText('核心 / 基础保留')).toBeTruthy();
  expect(within(kpiStrip).getByText('强烈建议弃置')).toBeTruthy();
  expect(within(kpiStrip).getByText('一般建议弃置')).toBeTruthy();
  expect(within(kpiStrip).getByText('轻度建议弃置')).toBeTruthy();
});

it('已保存方案即使原始评分资料损坏，也提前跳过且不显示任何卡片', () => {
  const snapshot = discardSnapshot();
  snapshot.souls = snapshot.souls!.map((soul) => ({
    ...soul,
    inPlan: true,
    randomAttrRolls: null,
  }));
  render(<FullLevelReview snapshot={snapshot} goToReading={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: '确认规则并分析' }));
  expect(screen.getByText('已跳过方案中 6 件')).toBeTruthy();
  expect(screen.queryByRole('article')).toBeNull();
  expect(screen.getByText(/方案中的满级御魂已全部跳过/)).toBeTruthy();
});

it('未读全的御魂自动跳过并给出补读提醒，旧快照缺失占用状态时明确提示原因', () => {
  const snapshot = discardSnapshot();
  snapshot.souls![0].randomAttrRolls = null;
  const { rerender } = render(<FullLevelReview snapshot={snapshot} goToReading={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: '确认规则并分析' }));
  expect(screen.getByText(/有 1 件御魂信息未读全/)).toBeTruthy();
  expect(screen.getAllByRole('article')).toHaveLength(5);

  const oldSnapshot = discardSnapshot();
  oldSnapshot.souls = oldSnapshot.souls!.map((soul) => ({ ...soul, inPlan: undefined }));
  const go = vi.fn();
  rerender(<FullLevelReview snapshot={oldSnapshot} goToReading={go} />);
  fireEvent.click(screen.getByRole('button', { name: '确认规则并分析' }));
  expect(screen.getByText(/部分御魂的方案占用状态未读取/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '重新读取角色' }));
  expect(go).toHaveBeenCalledOnce();
});

it('切换规则档位后旧报告和弹框失效；达到保留线的御魂不显示在弃置候选区且无包含规则保留项开关', () => {
  const snapshot = discardSnapshot();
  const [high, medium] = defaultRulePresetsStore().presets;
  const { rerender } = render(
    <FullLevelReview snapshot={snapshot} preset={medium} goToReading={vi.fn()} />,
  );
  fireEvent.click(screen.getByRole('button', { name: '确认规则并分析' }));
  fireEvent.click(screen.getByLabelText('选择第1件破势1号位御魂'));
  fireEvent.click(screen.getByRole('button', { name: '复核已选 (1)' }));
  expect(screen.getByRole('dialog')).toBeTruthy();
  rerender(<FullLevelReview snapshot={snapshot} preset={high} goToReading={vi.fn()} />);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByText(/旧报告与选择已失效/)).toBeTruthy();

  const keptSnapshot = discardSnapshot();
  keptSnapshot.souls = keptSnapshot.souls!.map((soul) => ({
    ...soul,
    randomAttrs: {
      speedAdditionVal: 2.5,
      critRateAdditionVal: 0.03,
      attackAdditionRate: 0.03,
      critPowerAdditionVal: 0.24,
    },
    randomAttrRolls: [
      ['speedAdditionVal', 1],
      ['critRateAdditionVal', 1],
      ['attackAdditionRate', 1],
      ...Array.from({ length: 6 }, () => ['critPowerAdditionVal', 1]),
    ],
  }));
  rerender(<FullLevelReview snapshot={keptSnapshot} preset={medium} goToReading={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: '确认规则并分析' }));
  expect(screen.queryByRole('article')).toBeNull();
  expect(screen.queryByLabelText('包含规则保留项')).toBeNull();
  expect(
    within(screen.getByLabelText('满级整理指标概览')).getByText('规则留 6 · 保护 0 · 手动 0'),
  ).toBeTruthy();
});
