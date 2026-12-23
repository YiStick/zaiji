// @vitest-environment jsdom
/** @file 验证共享属性上下限编辑器、11 项额外属性面板与对怪增伤口径控件的标准/紧凑布局及交互。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { DamageBonusFields, ExtraBonusPanel, StatBoundsEditor } from '@zaiji/game-assets';
import {
  EMPTY_SOUL_PANEL_BONUS,
  SOUL_ALL_CONSTRAINT_METRICS,
  type SoulBoundRule,
  type SoulDamageBonusMode,
  type SoulPanelBonus,
} from '../../src/shared/model/soul-metric-catalog';
import { commitNumberInput, openChoiceMenu, selectChoiceOption } from './ui-test-helpers';

/** 受控外壳用于端到端验证 StatBoundsEditor 的增删改与快捷操作。 */
function BoundsHarness({ layout }: { readonly layout: 'standard' | 'compact' }) {
  const [rules, setRules] = useState<SoulBoundRule[]>([{ metric: 'crit', min: 1, max: null }]);
  return (
    <StatBoundsEditor
      rules={rules}
      onChange={setRules}
      layout={layout}
      helpText={layout === 'compact' ? null : undefined}
    />
  );
}

/** 受控外壳用于验证 ExtraBonusPanel 的 11 项编辑、摘要与归零。 */
function ExtraHarness({ layout }: { readonly layout: 'standard' | 'compact' }) {
  const [value, setValue] = useState<SoulPanelBonus>({ ...EMPTY_SOUL_PANEL_BONUS });
  return (
    <ExtraBonusPanel
      value={value}
      onChange={setValue}
      layout={layout}
      defaultOpen={layout === 'compact'}
      helpText={layout === 'compact' ? null : undefined}
    />
  );
}

/** 受控外壳用于验证 DamageBonusFields 开关与狂骨鬼火 0–8 钳位。 */
function DamageHarness({ layout }: { readonly layout: 'standard' | 'compact' }) {
  const [mode, setMode] = useState<SoulDamageBonusMode>('panel');
  const [orbs, setOrbs] = useState(6);
  return (
    <DamageBonusFields
      mode={mode}
      onModeChange={setMode}
      kyokotsuOrbs={orbs}
      onKyokotsuOrbsChange={setOrbs}
      layout={layout}
      note={layout === 'compact' ? null : undefined}
    />
  );
}

describe('StatBoundsEditor 标准与紧凑双布局及 15 项上下限交互', () => {
  it('standard 布局支持 15 项指标增删、百分比/点数换算、快捷下限与清除范围', () => {
    const { container } = render(<BoundsHarness layout="standard" />);
    expect(container.querySelector('.sbe-row--standard')).toBeTruthy();

    const listbox = openChoiceMenu('限制 1 属性');
    expect(within(listbox).getAllByRole('option')).toHaveLength(SOUL_ALL_CONSTRAINT_METRICS.length);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect((screen.getByLabelText('限制 1 下限') as HTMLInputElement).value).toBe('100');

    fireEvent.click(screen.getByRole('button', { name: '清除限制 1 的范围' }));
    expect((screen.getByLabelText('限制 1 下限') as HTMLInputElement).value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: '满暴' }));
    expect((screen.getByLabelText('限制 1 下限') as HTMLInputElement).value).toBe('100');

    fireEvent.click(screen.getByRole('button', { name: '＋ 添加属性限制' }));
    selectChoiceOption('限制 2 属性', '防御');
    fireEvent.click(screen.getByRole('button', { name: '高防御' }));
    expect((screen.getByLabelText('限制 2 下限') as HTMLInputElement).value).toBe('2500');
    commitNumberInput(screen.getByLabelText('限制 2 上限'), '3200');
    expect((screen.getByLabelText('限制 2 上限') as HTMLInputElement).value).toBe('3200');

    fireEvent.click(screen.getByRole('button', { name: '删除限制 2' }));
    expect(screen.queryByRole('button', { name: '限制 2 属性' })).toBeNull();
  });

  it('compact 布局渲染窄栏卡片并在全部 15 项已用满时禁用新增按钮', () => {
    const { container } = render(<BoundsHarness layout="compact" />);
    expect(container.querySelector('.sbe-row--compact')).toBeTruthy();
    expect(container.querySelector('.sbe-help')).toBeNull();

    const fullRules: SoulBoundRule[] = SOUL_ALL_CONSTRAINT_METRICS.map((item) => ({
      metric: item.key,
      min: null,
      max: null,
    }));
    const onChange = vi.fn();
    render(<StatBoundsEditor rules={fullRules} onChange={onChange} layout="compact" />);
    const addButtons = screen.getAllByRole('button', { name: '＋ 添加属性限制' });
    expect((addButtons[1] as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('ExtraBonusPanel 11 项额外属性摘要与归零', () => {
  it('默认折叠、展示前两项摘要与溢出计数，并支持一键全部归零', () => {
    const { container } = render(<ExtraHarness layout="standard" />);
    const toggleBtn = screen.getByRole('button', { name: /额外属性/ });
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(toggleBtn.textContent).toContain('不见岳 / 因幡 / 契灵加成');

    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelectorAll('.ebp-grid input')).toHaveLength(11);

    commitNumberInput(screen.getByLabelText('额外固定攻击'), '600');
    commitNumberInput(screen.getByLabelText('额外暴伤%'), '120');
    commitNumberInput(screen.getByLabelText('额外速度'), '20');

    const summaryText = toggleBtn.textContent ?? '';
    expect(summaryText).toContain('已填 3 项');
    expect(summaryText).toContain('固攻+600');
    expect(summaryText).toContain('爆伤+120%');
    expect(summaryText).toContain('+1');

    fireEvent.click(screen.getByRole('button', { name: '全部归零' }));
    expect((screen.getByLabelText('额外固定攻击') as HTMLInputElement).value).toBe('0');
    expect(toggleBtn.textContent).toContain('不见岳 / 因幡 / 契灵加成');
  });

  it('compact 布局支持默认展开且隐藏说明文案', () => {
    const { container } = render(<ExtraHarness layout="compact" />);
    const root = container.querySelector('.ebp-details--compact');
    expect(root).toBeTruthy();
    expect(screen.getByRole('button', { name: /额外属性/ }).getAttribute('aria-expanded')).toBe(
      'true',
    );
    expect(container.querySelector('.ebp-help')).toBeNull();
  });
});

describe('DamageBonusFields 对怪增伤开关与狂骨鬼火 0–8 钳位', () => {
  it('standard 与 compact 布局切换增伤口径并严格钳位鬼火数至 0–8 整数', () => {
    render(<DamageHarness layout="standard" />);
    const toggle = screen.getByLabelText('计入套装/首领对怪增伤') as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect(screen.queryByLabelText(/狂骨计算鬼火数/)).toBeNull();

    fireEvent.click(toggle);
    const orbsInput = screen.getByLabelText(/狂骨计算鬼火数/) as HTMLInputElement;
    expect(orbsInput.value).toBe('6');
    expect(screen.getByText(/连乘破势/)).toBeTruthy();

    commitNumberInput(orbsInput, '12');
    expect(orbsInput.value).toBe('8');
    commitNumberInput(orbsInput, '-3');
    expect(orbsInput.value).toBe('0');
    commitNumberInput(orbsInput, '5.6');
    expect(orbsInput.value).toBe('6');

    fireEvent.click(toggle);
    expect(screen.queryByLabelText(/狂骨计算鬼火数/)).toBeNull();

    const { container } = render(<DamageHarness layout="compact" />);
    expect(container.querySelector('.dbf-root--compact')).toBeTruthy();
    fireEvent.click(within(container).getByLabelText('计入套装/首领对怪增伤'));
    expect(container.querySelector('.dbf-note')).toBeNull();
  });
});
