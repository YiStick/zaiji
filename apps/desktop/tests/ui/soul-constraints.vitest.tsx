/** @file 验证属性范围不重复、单位换算与删除后重新选择。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { expect, it } from 'vitest';
import { TargetInputs } from '../../src/features/soul-calculator/components/TargetInputs';
import type { Constraint } from '../../src/features/soul-calculator/model/search';
import {
  commitNumberInput,
  getChoiceTrigger,
  openChoiceMenu,
  selectChoiceOption,
} from './ui-test-helpers';

/**
 * 使用真实状态连接目标表单。
 * @returns 可交互的属性限制表单。
 */
function Harness() {
  /** 默认满暴和排序目标与计算页面一致。 */
  const [rules, setRules] = useState<Constraint[]>([{ metric: 'crit', min: 1, max: null }]);
  return <TargetInputs {...{ rules, setRules }} />;
}

it('自动添加未使用属性，禁止重复并允许删除后重新选择', () => {
  render(<Harness />);
  const add = screen.getByRole('button', { name: '＋ 添加属性限制' });
  fireEvent.click(add);
  expect(getChoiceTrigger('限制 1 属性').textContent?.trim()).toBe('暴击');
  const second = getChoiceTrigger('限制 2 属性');
  expect(second.textContent?.trim()).toBe('攻击');
  const secondList = openChoiceMenu(second);
  const critOption = within(secondList).getByRole('option', { name: '暴击' });
  expect(critOption.getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(critOption);
  expect(second.textContent?.trim()).toBe('攻击');
  fireEvent.click(second);
  for (let i = 0; i < 6; i++) fireEvent.click(add);
  expect((add as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getAllByRole('textbox')).toHaveLength(16);
  fireEvent.click(screen.getByRole('button', { name: '删除限制 1' }));
  expect((add as HTMLButtonElement).disabled).toBe(false);
  fireEvent.click(add);
  expect(getChoiceTrigger('限制 8 属性').textContent?.trim()).toBe('暴击');
});

it('百分比和点数的上下限均可编辑，切换属性时清空旧值', () => {
  render(<Harness />);
  const lower = screen.getByLabelText('限制 1 下限') as HTMLInputElement;
  const upper = screen.getByLabelText('限制 1 上限') as HTMLInputElement;
  expect(lower.value).toBe('100');
  expect(upper.value).toBe('');
  commitNumberInput(upper, '120');
  expect(upper.value).toBe('120');
  selectChoiceOption('限制 1 属性', '速度');
  expect((screen.getByLabelText('限制 1 下限') as HTMLInputElement).value).toBe('');
  expect((screen.getByLabelText('限制 1 上限') as HTMLInputElement).value).toBe('');
});

it('快捷值只设置下限，清除范围重置两个边界', () => {
  render(<Harness />);
  commitNumberInput(screen.getByLabelText('限制 1 上限'), '120');
  fireEvent.click(screen.getByRole('button', { name: '满暴' }));
  expect((screen.getByLabelText('限制 1 下限') as HTMLInputElement).value).toBe('100');
  expect((screen.getByLabelText('限制 1 上限') as HTMLInputElement).value).toBe('120');
  fireEvent.click(screen.getByRole('button', { name: '清除限制 1 的范围' }));
  expect((screen.getByLabelText('限制 1 下限') as HTMLInputElement).value).toBe('');
  expect((screen.getByLabelText('限制 1 上限') as HTMLInputElement).value).toBe('');
  selectChoiceOption('限制 1 属性', '暴击伤害');
  fireEvent.click(screen.getByRole('button', { name: '高暴伤' }));
  expect((screen.getByLabelText('限制 1 下限') as HTMLInputElement).value).toBe('250');
  selectChoiceOption('限制 1 属性', '效果命中');
  fireEvent.click(screen.getByRole('button', { name: '高命中' }));
  expect((screen.getByLabelText('限制 1 下限') as HTMLInputElement).value).toBe('150');
  selectChoiceOption('限制 1 属性', '攻击');
  fireEvent.click(screen.getByRole('button', { name: '高攻击' }));
  expect((screen.getByLabelText('限制 1 下限') as HTMLInputElement).value).toBe('8000');
});
