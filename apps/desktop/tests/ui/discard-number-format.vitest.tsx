/** @file 核验升级版整理卡片默认最多两位显示，同时保留全局偏好及原始属性计算精度。 */
import { render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DiscardSoulCard } from '../../src/features/soul-discard/components/DiscardSoulCard';
import { defaultRulePresetsStore } from '../../src/features/soul-discard/model/rule-preset-builtins';
import { analyzeWithRulePreset } from '../../src/features/soul-discard/model/rule-preset-engine';
import { defaultNumberDigits } from '../../src/shared/number-format';
import {
  getNumberDigits,
  numberDigitsKey,
  setNumberDigits,
} from '../../src/shared/preferences/number-digits';
import { discardSnapshot } from '../soul-discard-fixture';

afterEach(() => {
  setNumberDigits(defaultNumberDigits);
  localStorage.removeItem(numberDigitsKey);
});

it('全局设为六位时整理卡片仍默认最多两位，不修改原始数值及其他页面偏好', () => {
  const snapshot = discardSnapshot();
  const attrs = {
    attackAdditionVal: 50.678731258316226,
    defenseAdditionRate: 0.0540758584949886,
    speedAdditionVal: 5.719773594065562,
    debuffResist: 0.10015478987547426,
  };
  snapshot.souls![0] = {
    ...snapshot.souls![0],
    randomAttrs: attrs,
    randomAttrRolls: [
      ['attackAdditionVal', 1],
      ['defenseAdditionRate', 1],
      ['speedAdditionVal', 1],
      ['debuffResist', 1],
      ['defenseAdditionRate', 1],
      ['attackAdditionVal', 1],
      ['attackAdditionVal', 1],
      ['debuffResist', 1],
      ['debuffResist', 1],
    ],
  };
  const row = analyzeWithRulePreset(snapshot, defaultRulePresetsStore().presets[0]).rows[0];
  setNumberDigits(6);
  render(
    <DiscardSoulCard row={row} selected={false} kept={false} onSelect={vi.fn()} onKeep={vi.fn()} />,
  );
  for (const value of ['+50.68', '+5.41%', '+5.72', '+10.02%'])
    expect(screen.getByText(new RegExp(value.replace('+', '\\+')))).toBeTruthy();
  expect(row.soul.randomAttrs?.speedAdditionVal).toBe(5.719773594065562);
  expect(getNumberDigits()).toBe(6);
});
