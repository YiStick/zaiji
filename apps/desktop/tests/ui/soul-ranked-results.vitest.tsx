/** @file 验证多套结果数量、名次与全局显示精度，显示变化不改变原始排名。 */
import { render, screen } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import { CalculatorResult } from '../../src/features/soul-calculator/components/CalculatorResult';
import type { SearchResult } from '../../src/features/soul-calculator/model/search-types';
import { NumberPrecisionControl } from '../../src/shared/components/NumberPrecisionControl';
import { setNumberDigits } from '../../src/shared/preferences/number-digits';
import { selectChoiceOption } from './ui-test-helpers';

/** 明确降序的二十一套结果，用于验证展示上限与低精度下的同分显示。 */
const results: SearchResult[] = Array.from({ length: 21 }, (_, index) => ({
  value: 100.009 - index * 0.0001,
  panel: {
    attack: 100,
    hp: 1000,
    defense: 100,
    speed: 100,
    crit: 1,
    critDamage: 1.5,
    effectHit: 0,
    effectResist: 0,
  },
  pieces: [],
}));

beforeEach(() => {
  localStorage.clear();
  setNumberDigits(4);
});

it('最多展示二十套且只默认展开第一套，精度修改立即更新并保留排名', () => {
  const outcome = { result: results[0], results, checked: 21, incomplete: 0, truncated: false };
  const { container } = render(
    <>
      <NumberPrecisionControl />
      <CalculatorResult outcome={outcome} metric="attack" />
    </>,
  );
  const entries = container.querySelectorAll<HTMLDetailsElement>('.soul-solution');
  expect(entries).toHaveLength(20);
  expect(entries[0].open).toBe(true);
  expect(entries[1].open).toBe(false);
  expect(entries[0].querySelector('summary b')?.textContent).toBe('100.009');
  expect(entries[19].querySelector('summary b')?.textContent).toBe('100.0071');
  selectChoiceOption('最大小数位', '0 位');
  expect(entries[0].querySelector('summary b')?.textContent).toBe('100');
  expect(entries[19].querySelector('summary strong')?.textContent).toBe('第 20 套');
  expect(outcome.results[0].value).toBe(100.009);
  expect(container.querySelectorAll('.soul-solution')).toHaveLength(20);
});

it('不足二十套按实际数展示；无解不补空方案；百分比先换算再格式化', () => {
  const result = { ...results[0], value: 1.23456 };
  const { rerender, container } = render(
    <CalculatorResult
      outcome={{ result, results: [result], checked: 1, incomplete: 0, truncated: false }}
      metric="crit"
    />,
  );
  expect(screen.getByText('当前找到的 1 套方案')).toBeTruthy();
  expect(container.querySelector('summary b')?.textContent).toBe('123.456%');
  rerender(
    <CalculatorResult
      outcome={{ result: null, results: [], checked: 0, incomplete: 0, truncated: false }}
      metric="crit"
    />,
  );
  expect(container.querySelectorAll('.soul-solution')).toHaveLength(0);
  expect(screen.getByText('没有找到符合条件的方案')).toBeTruthy();
});
