/** @file 验证计算方案的御魂图标按套装编号匹配，未知编号保留占位。 */
import { render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { CalculatorResult } from '../../src/features/soul-calculator/components/CalculatorResult';

it('展示六个位置对应的御魂图标与未知御魂占位', () => {
  /** 使用截图中的五种御魂和一个未知套装，验证名称与素材来源。 */
  const ids = [300027, 300023, 300021, 300048, 300034, 999999];
  const pieces = ids.map((suitId, index) => ({
    uid: index,
    equipId: (index + 11) * 10000 + 6,
    suitId,
    baseAttrs: { attackAdditionVal: 1.23456 },
    randomAttrs: {},
  }));
  const panel = {
    attack: 100.12345,
    hp: 1000,
    defense: 100,
    speed: 100,
    crit: 1,
    critDamage: 1.5,
    effectHit: 0,
    effectResist: 0,
  };
  render(
    <CalculatorResult
      outcome={{
        result: { pieces, panel, value: 100 },
        checked: 1,
        truncated: false,
        incomplete: 0,
      }}
      metric="attack"
    />,
  );
  for (const [name, id] of [
    ['阴摩罗', 300027],
    ['木魅', 300023],
    ['薙魂', 300021],
    ['狂骨', 300048],
    ['蚌精', 300034],
  ] as const) {
    expect(screen.getByRole('img', { name: `${name}头像` }).getAttribute('src')).toBe(
      `/assets/souls/${id}.png`,
    );
  }
  expect(screen.getByLabelText('未识别御魂头像不可用')).toBeTruthy();
  const panelView = within(screen.getByRole('group', { name: '第 1 套面板' }));
  expect(panelView.getByText('100.1235')).toBeTruthy();
  expect(panelView.getAllByText('100')).toHaveLength(3);
  expect(screen.getAllByText('+1.2346')).toHaveLength(6);
});
