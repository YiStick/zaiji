/** @file 覆盖输出御魂传家宝面板的带速/无速口径切换、按套装筛选与明细弹框交互。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { SoulRecord } from '../../src/shared/types/account-types';
import { PveHeirloomPanel } from '../../src/features/soul-analysis/components/PveHeirloomPanel';
import { analyzePveHeirlooms } from '../../src/features/soul-analysis/model/pve-heirloom';

/** 构造能命中首领输出与普通输出传家宝的六星 +15 样本御魂。@returns 含完整手数与缺资料样本的御魂列表。 */
function heirloomSouls(): SoulRecord[] {
  const fullRolls: [string, number][] = [
    ['attackAdditionRate', 1],
    ['critRateAdditionVal', 1],
    ['critPowerAdditionVal', 1],
    ['speedAdditionVal', 1],
    ['critPowerAdditionVal', 1],
    ['critPowerAdditionVal', 1],
    ['critRateAdditionVal', 1],
    ['attackAdditionRate', 1],
    ['speedAdditionVal', 1],
  ];
  const noSpeedRolls: [string, number][] = [
    ['attackAdditionRate', 1],
    ['critRateAdditionVal', 1],
    ['critPowerAdditionVal', 1],
    ['maxHpAdditionVal', 1],
    ['critPowerAdditionVal', 1],
    ['critPowerAdditionVal', 1],
    ['critRateAdditionVal', 1],
    ['attackAdditionRate', 1],
    ['critRateAdditionVal', 1],
  ];
  return [
    {
      uid: 'h-boss-1',
      suitId: 300052,
      name: '荒骷髅',
      equipId: 110006,
      strongLevel: 15,
      singleAttr: 1,
      baseAttrs: { attackAdditionVal: 486 },
      randomAttrs: {
        attackAdditionRate: 0.06,
        critRateAdditionVal: 0.08,
        critPowerAdditionVal: 0.12,
        speedAdditionVal: 5.5,
      },
      randomAttrRolls: fullRolls,
    },
    {
      uid: 'h-norm-1',
      suitId: 300048,
      name: '狂骨',
      equipId: 160006,
      strongLevel: 15,
      baseAttrs: { critPowerAdditionVal: 0.89 },
      randomAttrs: {
        attackAdditionRate: 0.06,
        critRateAdditionVal: 0.11,
        critPowerAdditionVal: 0.12,
        maxHpAdditionVal: 114,
      },
      randomAttrRolls: noSpeedRolls,
    },
    {
      uid: 'h-missing-rolls',
      suitId: 300048,
      name: '狂骨',
      equipId: 110006,
      strongLevel: 15,
      baseAttrs: { attackAdditionVal: 486 },
      randomAttrs: { critRateAdditionVal: 0.14 },
    },
  ];
}

describe('PveHeirloomPanel 输出御魂传家宝面板', () => {
  it('覆盖空报告、带速/无速口径切换、单套装点击及明细弹框开关', () => {
    const { rerender } = render(<PveHeirloomPanel report={null} />);
    expect(screen.queryByLabelText('输出御魂传家宝')).toBeNull();

    const report = analyzePveHeirlooms(heirloomSouls());
    rerender(<PveHeirloomPanel report={report} digits={2} />);
    expect(screen.getByLabelText('输出御魂传家宝')).toBeTruthy();

    const detailBtns = screen.getAllByRole('button', { name: /查看明细/ });
    fireEvent.click(detailBtns[0]);
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '关闭' }));

    fireEvent.click(screen.getByRole('button', { name: /无速纯输出全中/ }));
    fireEvent.click(screen.getByRole('button', { name: /狂骨 · 1/ }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '关闭' }));
  });
});
