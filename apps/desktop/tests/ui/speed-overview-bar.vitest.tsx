/** @file 板块一顶部 3 张 KPI 概览卡与满速头/命中尾/抵抗尾直出交互测试。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SpeedOverviewBar } from '../../src/features/soul-analysis/components/SpeedOverviewBar';
import type {
  HeadTailEntry,
  HeadTailSummary,
  SpeedOverviewMetrics,
  SpeedSetResult,
} from '../../src/features/soul-analysis/model/speed-types';
import type { SoulRecord } from '../../src/shared/types/account-types';

/** 构造满速头尾测试条目与真实御魂记录。 */
function makeEntry(
  uid: string,
  suitId: string,
  suitName: string,
  position: number,
  mainAttr: string,
  subSpeed: number,
): HeadTailEntry {
  const step = subSpeed / 6;
  const soul: SoulRecord = {
    uid,
    equipId: (10 + position) * 10000 + 6,
    suitId: Number(suitId),
    strongLevel: 15,
    baseAttrs: { [mainAttr]: position === 2 ? 57 : 0.55 },
    randomAttrs: { speedAdditionVal: subSpeed, attackAdditionRate: 0.03 },
    randomAttrRolls: [
      ['speedAdditionVal', step],
      ['attackAdditionRate', 0.03],
      ['speedAdditionVal', step],
      ['speedAdditionVal', step],
      ['speedAdditionVal', step],
      ['speedAdditionVal', step],
      ['speedAdditionVal', step],
    ],
  };
  return {
    soul,
    uid,
    suitId,
    suitName,
    position,
    mainAttr,
    subSpeed,
    totalSpeed: position === 2 ? 57 + subSpeed : subSpeed,
    isFullSpeed: true,
  };
}

/** 构造最小概览指标对象。 */
function makeOverview(full6: HeadTailSummary): SpeedOverviewMetrics {
  const empty: HeadTailSummary = { heads: [], hitTails: [], resistTails: [] };
  return {
    true17Count: 1,
    fake17Count: 2,
    true16Count: 3,
    fullSpeedCount: full6.heads.length + full6.hitTails.length + full6.resistTails.length,
    unknownRollCount: 0,
    slotStats: [],
    headTailByThreshold: { true17: empty, fake17: empty, true16: empty, full6 },
  };
}

/** 构造散件 1~4 速测试条目。 */
function makeScatter(rank: number, soulSpeed: number | null): SpeedSetResult {
  return {
    id: `scatter-${rank}`,
    label: `散件${rank}速`,
    category: 'basic',
    suitId: null,
    resolvedSuitId: null,
    resolvedSuitName: null,
    status: soulSpeed === null ? 'incomplete' : 'ready',
    soulSpeed,
    pieces: [],
    weakestSlot: soulSpeed === null ? null : 3,
    nextIntegerTarget: soulSpeed === null ? null : Math.ceil(soulSpeed),
    gapToNextInteger: soulSpeed === null ? null : Math.ceil(soulSpeed) - soulSpeed,
    extraStatLabel: null,
    extraStatValue: null,
    note: null,
  };
}

describe('SpeedOverviewBar 与满速头尾直出卡', () => {
  it('渲染 3 张 KPI 卡、直接展示全部满速头/命中尾/抵抗尾芯片并支持查看详情弹框', () => {
    const heads = [
      makeEntry('h1', '300010', '招财猫', 2, 'speedAdditionVal', 17.245),
      makeEntry('h2', '300019', '火灵', 2, 'speedAdditionVal', 16.645),
    ];
    const hitTails = [makeEntry('t1', '300002', '雪幽魂', 4, 'debuffEnhance', 16.512)];
    const overview = makeOverview({ heads, hitTails, resistTails: [] });
    const scatterTop4 = [makeScatter(1, 157.621), makeScatter(2, 156.359)];
    const onInspectItem = vi.fn();

    render(
      <SpeedOverviewBar
        overview={overview}
        scatterTop4={scatterTop4}
        digits={3}
        onInspectItem={onInspectItem}
      />,
    );

    const grid = screen.getByLabelText('一速核心指标概览');
    expect(grid.querySelectorAll(':scope > article')).toHaveLength(3);
    expect(screen.getByText('5 手全中速 · 共 3 件')).toBeTruthy();
    expect(screen.queryByText('满速御魂统计（六星 +15）')).toBeNull();
    expect(screen.queryByRole('group', { name: '头尾速度门槛' })).toBeNull();

    // 计数高对比区分有值与零值，零值分类按钮禁用
    const headCountBtn = screen.getByRole('button', { name: '查看满速头（2 号位主速），共 2 件' });
    const resistCountBtn = screen.getByRole('button', {
      name: '查看满速抵抗尾（4 号位主抵抗），共 0 件',
    });
    expect(headCountBtn.querySelector('.sa-kpi-mini-val--hit')?.textContent).toBe('2');
    expect(resistCountBtn.querySelector('.sa-kpi-mini-val--zero')?.textContent).toBe('0');
    expect((resistCountBtn as HTMLButtonElement).disabled).toBe(true);

    // 点击分类计数打开全类详情弹框并展示每件 SoulPieceCard
    fireEvent.click(headCountBtn);
    const groupDialog = screen.getByRole('dialog');
    expect(within(groupDialog).getByText('满速头（2 号位主速） · 共 2 件')).toBeTruthy();
    expect(within(groupDialog).getByText('副速 +17.245 · 满速')).toBeTruthy();
    expect(within(groupDialog).getByText('副速 +16.645 · 满速')).toBeTruthy();
    fireEvent.click(within(groupDialog).getByRole('button', { name: '完成' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    // 点击单个芯片打开单件详情弹框并可通过关闭按钮收起
    fireEvent.click(screen.getByRole('button', { name: /雪幽魂.*\+16\.512/ }));
    const chipDialog = screen.getByRole('dialog');
    expect(within(chipDialog).getByText('命中尾 · 雪幽魂')).toBeTruthy();
    fireEvent.click(within(chipDialog).getByRole('button', { name: '关闭' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    // 散件一速与 1~4 速条点击回调保持可用
    fireEvent.click(screen.getByRole('button', { name: '查看 6 件' }));
    fireEvent.click(screen.getByRole('button', { name: /第 2 速/ }));
    expect(onInspectItem).toHaveBeenCalledTimes(2);
    expect(onInspectItem).toHaveBeenNthCalledWith(1, scatterTop4[0]);
    expect(onInspectItem).toHaveBeenNthCalledWith(2, scatterTop4[1]);
  });

  it('无满速头尾与未成套散件时展示空态文案且不报错', () => {
    const overview = makeOverview({ heads: [], hitTails: [], resistTails: [] });
    render(<SpeedOverviewBar overview={overview} scatterTop4={[makeScatter(1, null)]} />);

    expect(screen.getByText('当前暂无 5 手全中速头、命中尾或抵抗尾')).toBeTruthy();
    expect(screen.getByText('等待凑齐六星 +15 六件')).toBeTruthy();
    expect(screen.getByText('暂无均值')).toBeTruthy();
    expect(screen.getAllByText('未成套').length).toBeGreaterThanOrEqual(2);
  });
});
