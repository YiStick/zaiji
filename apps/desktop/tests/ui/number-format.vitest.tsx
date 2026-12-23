/** @file 验证用户精度的同步、持久化与边界，整数不补零且不改写原始数据。 */
import { act, render, screen } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import { formatDisplayNumber } from '../../src/shared/number-format';
import { NumberPrecisionControl } from '../../src/shared/components/NumberPrecisionControl';
import { SoulStats } from '../../src/features/souls/display';
import { numberDigitsKey, setNumberDigits } from '../../src/shared/preferences/number-digits';
import { getChoiceTrigger, selectChoiceOption } from './ui-test-helpers';

beforeEach(() => {
  localStorage.clear();
  setNumberDigits(4);
});

it('整数、末尾零、负零和百分比不保留无意义小数', () => {
  expect(formatDisplayNumber(486, 6)).toBe('486');
  expect(formatDisplayNumber(1.23, 4)).toBe('1.23');
  expect(formatDisplayNumber(-0.00001, 2)).toBe('0');
  expect(formatDisplayNumber(1.999, 0)).toBe('2');
  expect(formatDisplayNumber(Infinity)).toBe('未知');
  render(<SoulStats attrs={{ attackAdditionVal: 486, critRateAdditionVal: 0.055 }} />);
  expect(screen.getByText('+486')).toBeTruthy();
  expect(screen.getByText('+5.5%')).toBeTruthy();
});

it('同一设置即时更新御魂属性并保存，重新挂载仍使用所选精度', () => {
  /** attrs 保持同一原始对象，精度选择只能改变显示。 */
  const attrs = { attackAdditionVal: 121.6637, speedAdditionVal: 10 };
  const { unmount } = render(
    <>
      <NumberPrecisionControl />
      <SoulStats attrs={attrs} />
    </>,
  );
  selectChoiceOption('最大小数位', '2 位');
  expect(screen.getByText('+121.66')).toBeTruthy();
  expect(screen.getByText('+10')).toBeTruthy();
  expect(localStorage.getItem(numberDigitsKey)).toBe('2');
  expect(attrs.attackAdditionVal).toBe(121.6637);
  unmount();
  render(<NumberPrecisionControl />);
  expect(getChoiceTrigger('最大小数位').textContent).toContain('2 位');
});

it('跨窗口偏好更新会通知组件，非法设置回退默认精度', () => {
  render(
    <>
      <NumberPrecisionControl />
      <SoulStats attrs={{ speedAdditionVal: 2.44446 }} />
    </>,
  );
  act(() =>
    window.dispatchEvent(new StorageEvent('storage', { key: numberDigitsKey, newValue: '1' })),
  );
  expect(screen.getByText('+2.4')).toBeTruthy();
  act(() =>
    window.dispatchEvent(new StorageEvent('storage', { key: numberDigitsKey, newValue: '99' })),
  );
  expect(screen.getByText('+2.4445')).toBeTruthy();
});
